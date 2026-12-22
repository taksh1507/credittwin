// Dated cash ledger. Cash leaves once, at initiation. The card is credited later, at posting.
import { addDays, laterOf } from "./date";
import { positive, sum } from "./money";
import type { Card, CardState, CashEvent, LedgerRow, Payment, Profile, Stress } from "./types";

export const INCOME_KINDS = new Set(["salary", "other_income"]);

const EVENT_LABELS: Record<CashEvent["kind"], string> = {
  essential: "Essential expenses",
  emi: "Loan EMI",
  salary: "Salary",
  other_income: "Other income",
  other_expense: "Other expense",
  emergency: "Emergency expense",
};

export const cardName = (card: Pick<Card, "id" | "name">) => card.name ?? `Card ${card.id}`;

/** Replace (never duplicate) the delayed income event and add the emergency expense. */
export function applyStress(profile: Profile, stress: Stress): CashEvent[] {
  const events = profile.events.map((e) =>
    e.id === stress.salaryEventId ? { ...e, on: addDays(e.on, stress.delayDays) } : e,
  );
  if (stress.emergency.amount > 0n)
    events.push({ id: "emergency", kind: "emergency", on: stress.emergency.on, amount: stress.emergency.amount });
  return events;
}

/**
 * Running cash balance. Same-day order is: scheduled debits, then income, then card payments.
 * A card payment on payday therefore depends on the salary arriving before the cutoff.
 */
export function buildLedger(profile: Profile, events: CashEvent[], payments: Payment[]): LedgerRow[] {
  const incomeDates = new Set(events.filter((e) => INCOME_KINDS.has(e.kind)).map((e) => e.on));
  const entries = [
    ...events.map((e) => ({
      id: e.id,
      date: e.on,
      rank: INCOME_KINDS.has(e.kind) ? 1 : 0,
      type: (INCOME_KINDS.has(e.kind) ? "income" : "debit") as LedgerRow["type"],
      label: e.label ?? EVENT_LABELS[e.kind],
      delta: INCOME_KINDS.has(e.kind) ? e.amount : -e.amount,
      cardId: null as string | null,
    })),
    ...payments
      .filter((p) => p.amount > 0n)
      .map((p) => ({
        id: p.id,
        date: p.initiateOn,
        rank: 2,
        type: "payment" as LedgerRow["type"],
        label: `Payment to ${cardName(profile.cards.find((c) => c.id === p.cardId) ?? { id: p.cardId })}`,
        delta: -p.amount,
        cardId: p.cardId,
      })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.rank - b.rank || a.id.localeCompare(b.id));

  let balance = profile.openingCash;
  const row = (e: (typeof entries)[number]): LedgerRow => {
    balance += e.delta;
    return {
      id: e.id,
      date: e.date,
      type: e.type,
      label: e.label,
      delta: e.delta,
      balance,
      cardId: e.cardId,
      conditional: e.type === "payment" && incomeDates.has(e.date),
      belowReserve: balance < profile.reserve,
      negative: balance < 0n,
    };
  };
  const opening: LedgerRow = {
    id: "opening",
    date: profile.asOf,
    type: "opening",
    label: "Opening cash",
    delta: 0n,
    balance,
    cardId: null,
    conditional: false,
    belowReserve: balance < profile.reserve,
    negative: balance < 0n,
  };
  return [opening, ...entries.map(row)];
}

/**
 * Headroom above the reserve for a payment initiated on `date`: the tightest balance from the
 * end of that day onwards, minus the reserve. `bindingRow` is the row that sets the limit.
 */
export function capacityFrom(rows: LedgerRow[], reserve: bigint, date: string): { amount: bigint; bindingRow: LedgerRow } {
  let endOfDay = rows[0];
  for (const r of rows) if (r.date <= date) endOfDay = r;
  let binding = endOfDay;
  for (const r of rows) if (r.date > date && r.balance < binding.balance) binding = r;
  return { amount: binding.balance - reserve, bindingRow: binding };
}

/** Card position after every payment that has posted by `date` (all payments when date is null). */
export function cardStateAt(card: Card, payments: Payment[], date: string | null): CardState {
  const paid = sum(
    payments.filter((p) => p.cardId === card.id && (date === null || p.postOn <= date)).map((p) => p.amount),
  );
  const billed = card.statementDue === null ? null : positive(card.statementDue - paid);
  const current = positive(card.current - paid);
  return {
    cardId: card.id,
    current,
    billed,
    minimum: card.minimumDue === null ? null : positive(card.minimumDue - paid),
    unbilled: billed === null ? null : positive(current - billed),
    paid,
  };
}

export const postDate = (profile: Profile, initiateOn: string) => addDays(initiateOn, profile.postingLagDays);

/** Latest date a payment can be started and still post by the due date, never before today. */
export function lastInitiation(profile: Profile, dueOn: string): { on: string; missedCutoff: boolean } {
  const latest = addDays(dueOn, -profile.postingLagDays);
  return { on: laterOf(latest, profile.asOf), missedCutoff: latest < profile.asOf };
}
