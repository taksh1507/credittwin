// A "path" is a set of card payments replayed through the dated ledger.
import { equalUsage, type Slot, type Split } from "./allocation";
import { formatDate } from "./date";
import {
  buildLedger,
  capacityFrom,
  cardName,
  cardStateAt,
  INCOME_KINDS,
  lastInitiation,
  postDate,
} from "./ledger";
import { clamp, formatINR, max, min, positive, sum } from "./money";
import type { CashEvent, Draft, LedgerRow, Payment, PaymentKind, Profile } from "./types";
import { usageFor, type Usage } from "./usage";

export interface MinimumCheck {
  cardId: string;
  dueOn: string | null;
  required: bigint | null;
  coveredByDraft: bigint;
  outstandingAfterDraft: bigint | null;
  laterPayments: { amount: bigint; on: string }[];
  status: "none_due" | "covered_by_draft" | "planned" | "unfunded" | "late" | "unknown";
}

export interface Path {
  payments: Payment[];
  rows: LedgerRow[];
  totalPaid: bigint;
  minimums: MinimumCheck[];
  cash: {
    lowest: bigint;
    lowestOn: string;
    afterDues: bigint;
    afterDuesOn: string;
    final: bigint;
    firstBreach: LedgerRow | null;
    firstDeficit: LedgerRow | null;
    reserveGap: bigint;
    deficit: bigint;
  };
  /** Part of the proposal that was dropped so that no card is paid more than it owes. */
  trimmed: bigint;
  /** Card position and utilisation at the moment the draft posts, before later top-ups. */
  snapshot: { on: string; cards: ReturnType<typeof cardStateAt>[]; usage: Usage };
  final: { cards: ReturnType<typeof cardStateAt>[]; usage: Usage; unpaidBilled: bigint | null; unbilled: bigint | null };
  /** When the reserve and a minimum collide: the cost of each of the two ways out. */
  conflict: { payMinimumReserveGap: bigint; keepReserveUnpaidMinimum: bigint } | null;
}

export function payment(
  profile: Profile,
  kind: PaymentKind,
  cardId: string,
  amount: bigint,
  initiateOn: string,
  reason: string,
): Payment {
  return { id: `${kind}-${cardId}-${initiateOn}`, cardId, amount, initiateOn, postOn: postDate(profile, initiateOn), kind, reason };
}

export function draftPayments(profile: Profile, draft: Draft): Payment[] {
  return profile.cards
    .filter((c) => (draft.byCard[c.id] ?? 0n) > 0n)
    .map((c) => payment(profile, "draft", c.id, draft.byCard[c.id], draft.initiateOn, "Your proposed early payment"));
}

/** Minimum (and overdue) payments still needed after `existing`, started as late as is safe. */
export function mandatoryPayments(profile: Profile, existing: Payment[], only?: Set<string>): Payment[] {
  const out: Payment[] = [];
  for (const card of profile.cards) {
    if (only && !only.has(card.id)) continue;
    const paidNow = sum(existing.filter((p) => p.cardId === card.id && p.postOn <= postDate(profile, profile.asOf)).map((p) => p.amount));
    const overdue = positive(card.overdue - paidNow);
    if (overdue > 0n)
      out.push(payment(profile, "overdue", card.id, overdue, profile.asOf, `${cardName(card)} is already overdue`));
    if (card.minimumDue === null || card.dueOn === null) continue;
    const byDue = sum(existing.filter((p) => p.cardId === card.id && p.postOn <= card.dueOn!).map((p) => p.amount));
    const need = clamp(card.minimumDue - byDue - overdue, 0n, positive(card.current - byDue - overdue));
    if (need === 0n) continue;
    const start = lastInitiation(profile, card.dueOn);
    out.push(
      payment(profile, "minimum", card.id, need, start.on,
        start.missedCutoff
          ? `The cutoff for the ${formatDate(card.dueOn)} due date has passed`
          : `Covers the minimum due ${formatDate(card.dueOn)}`),
    );
  }
  return out;
}

/**
 * Never pays a card more than it owes. A required payment can come on top of the proposal (an overdue
 * amount paid today, or a minimum the proposal posts too late to cover), so the proposal is reduced.
 * `stillNeeded` keeps room for minimums that are not scheduled yet.
 */
function capToBalance(profile: Profile, payments: Payment[], stillNeeded: Record<string, bigint> = {}): Payment[] {
  const out = payments.map((p) => ({ ...p }));
  for (const card of profile.cards) {
    const mine = out.filter((p) => p.cardId === card.id);
    let excess = sum(mine.map((p) => p.amount)) + (stillNeeded[card.id] ?? 0n) - card.current;
    const reducible = mine
      .filter((p) => p.kind === "draft")
      .sort((a, b) => b.postOn.localeCompare(a.postOn));
    for (const p of reducible) {
      if (excess <= 0n) break;
      const cut = min(excess, p.amount);
      p.amount -= cut;
      excess -= cut;
    }
  }
  return out.filter((p) => p.amount > 0n);
}

const lastDueDate = (profile: Profile) =>
  profile.cards.reduce((d, c) => (c.dueOn && c.dueOn > d ? c.dueOn : d), profile.asOf);

export function evaluatePath(profile: Profile, events: CashEvent[], draft: Draft, payments: Payment[]): Path {
  const rows = buildLedger(profile, events, payments);
  const lowest = rows.reduce((a, r) => (r.balance < a.balance ? r : a), rows[0]);
  const horizonDue = lastDueDate(profile);
  const afterDuesRow = rows.filter((r) => r.date <= horizonDue).at(-1) ?? rows[0];
  const draftOnly = payments.filter((p) => p.kind === "draft");
  const proposed = draftPayments(profile, draft);
  // A path with no draft payments at all (waiting, or a goal schedule) has nothing to trim.
  const trimmed = draft.total === 0n ? 0n : positive(sum(proposed.map((p) => p.amount)) - sum(draftOnly.map((p) => p.amount)));

  const minimums: MinimumCheck[] = profile.cards.map((card) => {
    const coveredByDraft = sum(
      draftOnly.filter((p) => p.cardId === card.id && (!card.dueOn || p.postOn <= card.dueOn)).map((p) => p.amount),
    );
    const later = payments.filter((p) => p.cardId === card.id && p.kind !== "draft" && (!card.dueOn || p.initiateOn <= card.dueOn));
    const base = {
      cardId: card.id,
      dueOn: card.dueOn,
      required: card.minimumDue,
      coveredByDraft: card.minimumDue === null ? 0n : clamp(coveredByDraft, 0n, card.minimumDue),
      outstandingAfterDraft: card.minimumDue === null ? null : positive(card.minimumDue - coveredByDraft),
      laterPayments: later.map((p) => ({ amount: p.amount, on: p.initiateOn })),
    };
    if (card.minimumDue === null || (card.dueOn === null && card.minimumDue > 0n)) return { ...base, status: "unknown" };
    if (card.minimumDue === 0n) return { ...base, status: "none_due" };
    if (coveredByDraft >= card.minimumDue) return { ...base, status: "covered_by_draft" };
    const byDue = sum(payments.filter((p) => p.cardId === card.id && p.postOn <= card.dueOn!).map((p) => p.amount));
    if (byDue < card.minimumDue || card.overdue > 0n) return { ...base, status: "late" };
    const unfunded = later.some((p) => (rows.find((r) => r.id === p.id)?.balance ?? 0n) < 0n);
    return { ...base, status: unfunded ? "unfunded" : "planned" };
  });

  const draftPost = postDate(profile, draft.initiateOn);
  const snapshotCards = profile.cards.map((c) => cardStateAt(c, draftOnly, draftPost));
  const finalCards = profile.cards.map((c) => cardStateAt(c, payments, null));
  const balances = (states: typeof finalCards) => Object.fromEntries(states.map((s) => [s.cardId, s.current]));
  const unknownBill = finalCards.some((s) => s.billed === null);

  const reserveGap = positive(profile.reserve - lowest.balance);
  const extraMinimums = sum(payments.filter((p) => p.kind === "minimum" || p.kind === "overdue").map((p) => p.amount));

  return {
    payments,
    rows,
    totalPaid: sum(payments.map((p) => p.amount)),
    trimmed,
    minimums,
    cash: {
      lowest: lowest.balance,
      lowestOn: lowest.date,
      afterDues: afterDuesRow.balance,
      afterDuesOn: horizonDue,
      final: rows.at(-1)!.balance,
      firstBreach: rows.find((r) => r.belowReserve) ?? null,
      firstDeficit: rows.find((r) => r.negative) ?? null,
      reserveGap,
      deficit: positive(-lowest.balance),
    },
    snapshot: { on: draftPost, cards: snapshotCards, usage: usageFor(profile.cards, balances(snapshotCards)) },
    final: {
      cards: finalCards,
      usage: usageFor(profile.cards, balances(finalCards)),
      unpaidBilled: unknownBill ? null : sum(finalCards.map((s) => s.billed!)),
      unbilled: unknownBill ? null : sum(finalCards.map((s) => s.unbilled!)),
    },
    conflict:
      reserveGap > 0n && extraMinimums > 0n
        ? { payMinimumReserveGap: reserveGap, keepReserveUnpaidMinimum: reserveGap < extraMinimums ? reserveGap : extraMinimums }
        : null,
  };
}

/** The proposal plus only what is mandatory. Used for every risk check. */
export function requiredPath(profile: Profile, events: CashEvent[], draft: Draft): Path {
  const early = draftPayments(profile, draft);
  return evaluatePath(profile, events, draft, capToBalance(profile, [...early, ...mandatoryPayments(profile, early)]));
}

/** Date of the next expected income, when the rest of the bill is normally paid. */
export function settlementDate(profile: Profile, events: CashEvent[]): string {
  const incomes = events.filter((e) => INCOME_KINDS.has(e.kind) && e.on >= profile.asOf).map((e) => e.on).sort();
  return incomes[0] ?? profile.asOf;
}

export function slotsFor(profile: Profile, paid: Payment[], floors: Record<string, bigint>): Slot[] | null {
  if (profile.cards.some((c) => c.limit === null)) return null;
  return profile.cards.map((c) => {
    const state = cardStateAt(c, paid, null);
    return { cardId: c.id, balance: state.current, limit: c.limit!, statement: state.billed ?? state.current, floor: floors[c.id] ?? 0n };
  });
}

/** Most that can be paid before and across the cycle while the reserve survives every later event. */
export function capacities(profile: Profile, events: CashEvent[]) {
  const base = buildLedger(profile, events, []);
  const total = sum(profile.cards.map((c) => c.current));
  const settle = settlementDate(profile, events);
  const early = capacityFrom(base, profile.reserve, profile.asOf);
  const cycle = capacityFrom(base, profile.reserve, settle);
  return {
    payable: total,
    early: clamp(early.amount, 0n, total),
    earlyBinding: early.bindingRow,
    cycle: clamp(cycle.amount, 0n, total),
    cycleBinding: cycle.bindingRow,
    settleOn: settle,
  };
}

/**
 * Split `amount` over the cards. Billed amounts are cleared before newer spending is touched, since an
 * unpaid bill can attract charges. Within that, utilisation is evened out when limits are known.
 */
function spread(profile: Profile, paid: Payment[], floors: Record<string, bigint>, amount: bigint): Split {
  const slots = slotsFor(profile, paid, floors);
  if (slots) {
    const billed = sum(slots.map((s) => s.statement));
    return amount < billed
      ? equalUsage(slots.map((s) => ({ ...s, cap: s.statement })), amount)
      : equalUsage(slots.map((s) => ({ ...s, floor: max(s.floor, s.statement) })), amount);
  }
  let left = amount;
  return Object.fromEntries(
    profile.cards.map((c) => {
      const balance = cardStateAt(c, paid, null).current;
      const pay = clamp(left, floors[c.id] ?? 0n, balance);
      left -= pay;
      return [c.id, pay];
    }),
  );
}

/**
 * The one way a schedule is built: the early payments, any minimum due before `on` can post, then a
 * top-up on `on` that brings everything to `total`. Minimums count towards the total, and are paid
 * in full even when they exceed it.
 */
export function scheduleFor(profile: Profile, first: Payment[], on: string, total: bigint, reason: string): Payment[] {
  const onPost = postDate(profile, on);
  const late = new Set(profile.cards.filter((c) => c.dueOn && onPost > c.dueOn).map((c) => c.id));
  const forced = mandatoryPayments(profile, first, late);
  const overdue = mandatoryPayments(profile, first).filter((p) => p.kind === "overdue" && !late.has(p.cardId));
  const scheduled = [...first, ...forced, ...overdue];
  // What the top-up itself must carry: the part of each minimum not already posting by its due date.
  const floors = Object.fromEntries(
    profile.cards.map((c) => {
      const byDue = sum(scheduled.filter((p) => p.cardId === c.id && (!c.dueOn || p.postOn <= c.dueOn)).map((p) => p.amount));
      return [c.id, late.has(c.id) ? 0n : clamp((c.minimumDue ?? 0n) - byDue, 0n, c.current)];
    }),
  );
  const paid = capToBalance(profile, scheduled, floors);
  const committed = sum(paid.map((p) => p.amount));
  const topUp = max(positive(total - committed), sum(Object.values(floors)));
  const split = spread(profile, paid, floors, topUp);
  const extra = profile.cards
    .filter((c) => (split[c.id] ?? 0n) > 0n)
    .map((c) => payment(profile, "top_up", c.id, split[c.id], on, reason));
  return [...paid, ...extra];
}

/**
 * The full cycle: the draft, then a top-up on income day up to what the reserve allows.
 * `waiting` moves the same total to income day.
 */
export function cyclePaths(profile: Profile, events: CashEvent[], draft: Draft): { early: Path; wait: Path } {
  const caps = capacities(profile, events);
  const settle = caps.settleOn;
  const settlePost = postDate(profile, settle);
  const late = new Set(profile.cards.filter((c) => c.dueOn && settlePost > c.dueOn).map((c) => c.id));
  const reason = `Pays more of the bill after income on ${formatDate(settle)}, keeping the ${formatINR(profile.reserve)} reserve`;
  const early = evaluatePath(profile, events, draft, scheduleFor(profile, draftPayments(profile, draft), settle, caps.cycle, reason));

  // Waiting: identical end allocation per card, paid on income day, minimums still on time.
  const endByCard = Object.fromEntries(profile.cards.map((c) => [c.id, sum(early.payments.filter((p) => p.cardId === c.id).map((p) => p.amount))]));
  const none: Draft = { initiateOn: profile.asOf, total: 0n, byCard: {} };
  // An overdue amount never waits.
  const forced = [
    ...mandatoryPayments(profile, [], late),
    ...mandatoryPayments(profile, []).filter((p) => p.kind === "overdue" && !late.has(p.cardId)),
  ];
  const settlement = profile.cards
    .map((c) => ({ c, amount: positive(endByCard[c.id] - sum(forced.filter((p) => p.cardId === c.id).map((p) => p.amount))) }))
    .filter((x) => x.amount > 0n)
    .map((x) => payment(profile, "settlement", x.c.id, x.amount, settle, `Waits for income on ${formatDate(settle)}`));
  const wait = evaluatePath(profile, events, none, [...forced, ...settlement]);
  return { early, wait };
}

/** True when some card's minimum cannot be checked because a figure or its date is missing. */
export const minimumsUnknown = (profile: Profile) =>
  profile.cards.some((c) => c.minimumDue === null || (c.dueOn === null && c.minimumDue > 0n));
