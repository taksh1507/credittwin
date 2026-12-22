// Smallest correction: the fewest paise moved between proposed payments so that dues and reserve hold.
import { formatDate } from "./date";
import { buildLedger, capacityFrom, cardName, lastInitiation, postDate } from "./ledger";
import { clamp, formatINR, min, positive, sum } from "./money";
import { payment, requiredPath, type Path } from "./paths";
import type { CashEvent, Draft, Payment, Profile } from "./types";

export interface Repair {
  status: "not_needed" | "fix" | "adjust_total" | "impossible" | "unavailable";
  original: Draft;
  proposed: Draft | null;
  moved: bigint;
  transfers: { from: string; to: string; amount: bigint }[];
  explanation: string[];
  /** Replay of the proposed draft, proving the claim. */
  result: Path | null;
}

/**
 * How much of each card's minimum this transfer must carry: the part that cannot be paid later,
 * by its own due date, out of cash above the reserve. A later-due card may also give up part of
 * its share when that part can safely wait. Runs in O(cards × ledger rows + cards²).
 */
function requiredFromDraft(profile: Profile, events: CashEvent[], draft: Draft, current: Record<string, bigint>) {
  const lump: Payment = payment(profile, "draft", "*", draft.total, draft.initiateOn, "total");
  const rows = buildLedger(profile, events, [lump]);
  const floors: Record<string, bigint> = {};
  const binding: string[] = [];
  let used = 0n;
  /** Spare headroom left at each due date, in due order, after the deferrals made so far. */
  const slack: { id: string; spare: bigint; onTime: boolean }[] = [];
  const ordered = [...profile.cards]
    .filter((c) => c.minimumDue !== null && c.dueOn !== null)
    .sort((a, b) => a.dueOn!.localeCompare(b.dueOn!) || a.id.localeCompare(b.id));
  for (const card of ordered) {
    const proposed = current[card.id] ?? 0n;
    const draftOnTime = postDate(profile, draft.initiateOn) <= card.dueOn!;
    // A transfer that posts after the due date cannot count towards that minimum.
    const shortfall = draftOnTime ? positive(card.minimumDue! - proposed) : card.minimumDue!;
    const start = lastInitiation(profile, card.dueOn!);
    const headroom = start.missedCutoff ? 0n : positive(capacityFrom(rows, profile.reserve, start.on).amount);
    const deferred = min(shortfall, positive(headroom - used));
    used += deferred;
    slack.push({ id: card.id, spare: positive(headroom - used), onTime: draftOnTime });
    const need = shortfall - deferred;
    floors[card.id] = !draftOnTime ? 0n : need > 0n ? proposed + need : min(proposed, card.minimumDue!);
    if (need > 0n)
      binding.push(
        `${cardName(card)} needs ${formatINR(floors[card.id])} from this payment: its ${formatINR(card.minimumDue!)} minimum is due ${formatDate(card.dueOn!)} and only ${formatINR(deferred)} can be paid later without touching the reserve.`,
      );
  }
  // If the surplus above those floors is not enough, move later-due cards' covered minimum to a
  // later payment, but only as far as every following due date still has headroom for it.
  const share = (id: string) => (current[id] ?? 0n) > (floors[id] ?? 0n) ? current[id] : (floors[id] ?? 0n);
  let missing = sum(profile.cards.map((c) => share(c.id))) - draft.total
    - sum(profile.cards.map((c) => positive((current[c.id] ?? 0n) - (floors[c.id] ?? 0n))));
  for (let j = slack.length - 1; j >= 0 && missing > 0n; j--) {
    const { id, onTime } = slack[j];
    if (!onTime || (current[id] ?? 0n) < floors[id]) continue;
    const take = min(missing, floors[id], ...slack.slice(j).map((s) => s.spare));
    floors[id] -= take;
    missing -= take;
    for (const s of slack.slice(j)) s.spare -= take;
  }
  return { floors, binding };
}

/** Move money from surplus to shortfall; trim or top up so the split sums to `total`. */
function fit(profile: Profile, proposal: Record<string, bigint>, floors: Record<string, bigint>, total: bigint) {
  // Leave room for required payments made separately: the minimum when this transfer posts after the
  // due date, or an overdue amount that is paid today, before a later transfer.
  const post = postDate(profile, profile.draft.initiateOn);
  const cap = (c: Profile["cards"][number]) => {
    if (c.dueOn && post > c.dueOn) return positive(c.current - (c.minimumDue ?? 0n));
    return post > postDate(profile, profile.asOf) ? positive(c.current - c.overdue) : c.current;
  };
  const split: Record<string, bigint> = Object.fromEntries(
    profile.cards.map((c) => [c.id, clamp(proposal[c.id] ?? 0n, floors[c.id] ?? 0n, cap(c))]),
  );
  let excess = sum(Object.values(split)) - total;
  // Take from the later-due card first: its money can wait longest.
  const donors = [...profile.cards].sort((a, b) => (b.dueOn ?? "9999").localeCompare(a.dueOn ?? "9999") || a.id.localeCompare(b.id));
  const onlyDonor = donors.filter((c) => (proposal[c.id] ?? 0n) >= (floors[c.id] ?? 0n));
  for (const card of onlyDonor) {
    if (excess <= 0n) break;
    const take = min(excess, positive(split[card.id] - (floors[card.id] ?? 0n)));
    split[card.id] -= take;
    excess -= take;
  }
  for (const card of [...donors].reverse()) {
    if (excess >= 0n) break;
    const add = min(-excess, positive(cap(card) - split[card.id]));
    split[card.id] += add;
    excess += add;
  }
  return excess === 0n ? split : null;
}

const movedBetween = (a: Record<string, bigint>, b: Record<string, bigint>, ids: string[]) => {
  const diffs = ids.map((id) => (b[id] ?? 0n) - (a[id] ?? 0n));
  return sum(diffs.map((d) => (d < 0n ? -d : d)));
};

function transfersBetween(profile: Profile, from: Record<string, bigint>, to: Record<string, bigint>) {
  const down = profile.cards.map((c) => ({ id: c.id, left: positive((from[c.id] ?? 0n) - (to[c.id] ?? 0n)) })).filter((x) => x.left > 0n);
  const up = profile.cards.map((c) => ({ id: c.id, left: positive((to[c.id] ?? 0n) - (from[c.id] ?? 0n)) })).filter((x) => x.left > 0n);
  const out: Repair["transfers"] = [];
  for (const u of up)
    for (const d of down) {
      const amount = min(u.left, d.left);
      if (amount > 0n) out.push({ from: d.id, to: u.id, amount });
      u.left -= amount;
      d.left -= amount;
    }
  return out;
}

const passes = (path: Path) =>
  path.trimmed === 0n && path.cash.reserveGap === 0n && path.minimums.every((m) => m.status !== "late" && m.status !== "unfunded");

export function smallestRepair(profile: Profile, events: CashEvent[]): Repair {
  const draft = profile.draft;
  const original = requiredPath(profile, events, draft);
  const base = { original: draft, proposed: null, moved: 0n, transfers: [], result: null };
  const unknown = profile.cards.filter((c) => c.minimumDue === null || c.dueOn === null);
  if (unknown.length)
    return { ...base, status: "unavailable", explanation: unknown.map((c) => `Add the minimum due and due date for ${cardName(c)} to check a correction.`) };
  if (passes(original))
    return { ...base, status: "not_needed", explanation: ["This split already covers every minimum and keeps the reserve. No money needs to move."] };

  const ids = profile.cards.map((c) => c.id);
  const attempt = (total: bigint) => {
    const { floors, binding } = requiredFromDraft(profile, events, { ...draft, total }, draft.byCard);
    const split = fit(profile, draft.byCard, floors, total);
    if (!split) return null;
    const proposed: Draft = { initiateOn: draft.initiateOn, total, byCard: split };
    const result = requiredPath(profile, events, proposed);
    return passes(result) ? { proposed, result, binding } : null;
  };

  const overpays = (extra: bigint) =>
    `As entered, ${formatINR(extra)} would overpay a card, because a required amount has to be paid separately first.`;
  const same = attempt(draft.total);
  if (same) {
    const moved = movedBetween(draft.byCard, same.proposed.byCard, ids) / 2n;
    return {
      status: "fix",
      original: draft,
      proposed: same.proposed,
      moved,
      transfers: transfersBetween(profile, draft.byCard, same.proposed.byCard),
      explanation: original.trimmed > 0n ? [overpays(original.trimmed), ...same.binding] : same.binding,
      result: same.result,
    };
  }

  // The fixed total cannot work. Offer a separately labelled change of amount.
  const rows = buildLedger(profile, events, []);
  const room = capacityFrom(rows, profile.reserve, draft.initiateOn);
  const minimumsNeeded = sum(profile.cards.map((c) => c.minimumDue ?? 0n));
  const reason = `${formatINR(draft.total)} cannot work. The first limit is ${room.bindingRow.label} on ${formatDate(room.bindingRow.date)}: at most ${formatINR(positive(room.amount))} can be paid on ${formatDate(draft.initiateOn)} with the ${formatINR(profile.reserve)} reserve intact.`;
  const candidates = [
    min(draft.total, positive(room.amount), draft.total - original.trimmed),
    min(positive(room.amount), minimumsNeeded),
  ];
  for (const total of candidates) {
    const found = total === draft.total ? null : attempt(total);
    if (found)
      return {
        status: "adjust_total",
        original: draft,
        proposed: found.proposed,
        moved: movedBetween(draft.byCard, found.proposed.byCard, ids),
        transfers: transfersBetween(profile, draft.byCard, found.proposed.byCard),
        explanation: [reason, `Change the total to ${formatINR(total)}. The later-due card gives up its surplus first.`, ...found.binding],
        result: found.result,
      };
  }
  const lateCards = profile.cards.filter((c) => postDate(profile, draft.initiateOn) > c.dueOn!);
  return {
    ...base,
    status: "impossible",
    explanation: [
      reason,
      ...lateCards.map((c) => `A payment started ${formatDate(draft.initiateOn)} posts after ${cardName(c)}'s due date of ${formatDate(c.dueOn!)}.`),
      "No change to this payment meets both the dues and the reserve. Contact the card issuer about options before the due date.",
    ],
  };
}
