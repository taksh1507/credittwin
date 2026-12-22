// Breaking points: the last input that works and the next one that fails, each found by replay.
import { addDays, formatDate } from "./date";
import { applyStress, buildLedger, capacityFrom, postDate } from "./ledger";
import { formatINR, positive } from "./money";
import { cyclePaths, minimumsUnknown, requiredPath, type Path } from "./paths";
import { planTarget } from "./target";
import { referencesBetween } from "./timing";
import type { LedgerRow, Profile, Stress } from "./types";

export type Constraint = "reserve" | "zero" | "minimum" | "snapshot" | "target";
export const CONSTRAINT_LABELS: Record<Constraint, string> = {
  reserve: "Keep the cash reserve",
  zero: "Stay above ₹0",
  minimum: "Cover every minimum on time",
  snapshot: "Post before the next reporting date",
  target: "Reach your utilisation target on time",
};

export interface Boundary {
  constraint: Constraint;
  alreadyFails: boolean;
  lastPass: { value: number; label: string } | null;
  firstFail: { value: number; label: string; row: LedgerRow | null; gap: bigint } | null;
  testedTo: number;
}

interface Outcome {
  ok: boolean;
  row: LedgerRow | null;
  gap: bigint;
}

function check(profile: Profile, stress: Stress, lag: number, snapshotOn: string | null): Record<Constraint, Outcome> {
  const p = { ...profile, postingLagDays: lag };
  const events = applyStress(p, stress);
  const path = requiredPath(p, events, p.draft);
  const missing = path.minimums.filter((m) => m.status === "late" || m.status === "unfunded");
  const goal = p.target ? planTarget(p, events) : null;
  return {
    reserve: { ok: path.cash.reserveGap === 0n, row: path.cash.firstBreach, gap: path.cash.reserveGap },
    zero: { ok: path.cash.deficit === 0n, row: path.cash.firstDeficit, gap: path.cash.deficit },
    minimum: {
      ok: missing.length === 0,
      row: path.rows.find((r) => r.type === "payment" && r.cardId === missing[0]?.cardId) ?? null,
      gap: missing.reduce((a, m) => a + (m.outstandingAfterDraft ?? 0n), 0n),
    },
    snapshot: { ok: snapshotOn === null || postDate(p, p.draft.initiateOn) <= snapshotOn, row: null, gap: 0n },
    target: { ok: !goal || ["feasible", "met_already", "met_at_risk"].includes(goal.status), row: goal?.limitingRow ?? null, gap: goal?.gap ?? 0n },
  };
}

function scan(constraint: Constraint, max: number, run: (v: number) => Outcome, label: (v: number) => string): Boundary {
  let lastPass: Boundary["lastPass"] = null;
  for (let v = 0; v <= max; v++) {
    const o = run(v);
    if (!o.ok)
      return { constraint, alreadyFails: v === 0, lastPass, firstFail: { value: v, label: label(v), row: o.row, gap: o.gap }, testedTo: v };
    lastPass = { value: v, label: label(v) };
  }
  return { constraint, alreadyFails: false, lastPass, firstFail: null, testedTo: max };
}

export interface StressReport {
  salary: { eventId: string; baseDate: string; boundaries: Boundary[] } | null;
  emergency: {
    on: string;
    /** Largest extra expense that keeps the reserve, on top of the current emergency. Null if already broken. */
    spareForReserve: bigint | null;
    spareForZero: bigint | null;
    /** The same limit if the income-day top-up is skipped. */
    spareWithoutTopUp: bigint | null;
    /** The limit replayed with the planned payments unchanged: lowest balance at it, and ₹1 above it. */
    replay: { atLimit: bigint; oneRupeeAbove: bigint } | null;
    breakRow: LedgerRow | null;
  };
  lag: Boundary[];
  snapshotOn: string | null;
  notes: string[];
}

export function stressReport(profile: Profile): StressReport {
  const notes: string[] = [];
  const onTime = addDays(profile.draft.initiateOn, 1);
  const snapshotOn = profile.draft.total > 0n ? (referencesBetween(onTime, addDays(onTime, 31))[0]?.on ?? null) : null;

  // A constraint that cannot be calculated is left out and explained, never reported as passing.
  const goalStatus = profile.target ? planTarget(profile, applyStress(profile, profile.stress)).status : "no_target";
  const testable = (c: Constraint) =>
    (c !== "target" || !["blocked", "no_target"].includes(goalStatus)) &&
    (c !== "minimum" || !minimumsUnknown(profile)) &&
    (c !== "snapshot" || snapshotOn !== null);
  if (goalStatus === "blocked") notes.push("Your utilisation goal cannot be tested until the missing card details are added.");
  if (minimumsUnknown(profile)) notes.push("Minimums cannot be tested, and cash results leave out payments whose amount or date is unknown.");

  const salaryEvent = profile.events.find((e) => e.id === profile.stress.salaryEventId);
  const salary = salaryEvent
    ? {
        eventId: salaryEvent.id,
        baseDate: salaryEvent.on,
        boundaries: (["reserve", "zero", "minimum", "target"] as Constraint[])
          .filter(testable)
          .map((c) =>
            scan(
              c,
              45,
              (d) => check(profile, { ...profile.stress, delayDays: d }, profile.postingLagDays, snapshotOn)[c],
              (d) => `${formatDate(addDays(salaryEvent.on, d))} (${d === 0 ? "on time" : `${d} ${d === 1 ? "day" : "days"} late`})`,
            ),
          ),
      }
    : null;
  if (!salary) notes.push("No income event is selected, so salary delay is not tested.");

  const events = applyStress(profile, profile.stress);
  const on = profile.stress.emergency.on;
  const room = (rows: LedgerRow[]) => {
    // An expense on `on` is debited before that day's income and payments, so it comes out of the balance
    // carried into the day as well as moving every later row.
    const after = rows.filter((r) => r.date >= on);
    const before = rows.filter((r) => r.date < on).at(-1) ?? rows[0];
    const tight = after.reduce((a, r) => (r.balance < a.balance ? r : a), before);
    const spare = tight.balance - profile.reserve;
    const earlierOk = rows.every((r) => !r.belowReserve);
    return { tight, forReserve: earlierOk && spare >= 0n ? spare : null, forZero: rows.every((r) => !r.negative) ? positive(tight.balance) : null };
  };
  // The planned schedule includes the income-day top-up; spending that money is not spare.
  const schedule = cyclePaths(profile, events, profile.draft).early;
  const planned = room(schedule.rows);
  const lowestWith = (extra: bigint) =>
    buildLedger(profile, [...events, { id: "boundary", kind: "emergency", on, amount: extra }], schedule.payments)
      .reduce((a, r) => (r.balance < a ? r.balance : a), profile.openingCash);
  const limit = planned.forReserve;
  const path: Path = requiredPath(profile, events, profile.draft);
  const required = room(buildLedger(profile, events, path.payments));
  const fromToday = capacityFrom(buildLedger(profile, events, path.payments), profile.reserve, on);

  const lag = (["reserve", "minimum", "snapshot", "target"] as Constraint[])
    .filter(testable)
    .map((c) =>
      scan(c, 14, (v) => check(profile, profile.stress, v, snapshotOn)[c], (v) => `${v}-day posting`),
    );

  if (path.trimmed > 0n) notes.push(`${formatINR(path.trimmed)} of the proposal would overpay a card and is left out.`);
  return {
    salary,
    emergency: {
      on,
      spareForReserve: planned.forReserve,
      spareForZero: planned.forZero,
      spareWithoutTopUp: required.forReserve,
      replay: limit === null ? null : { atLimit: lowestWith(limit), oneRupeeAbove: lowestWith(limit + 100n) },
      breakRow: planned.tight,
    },
    lag,
    snapshotOn,
    notes: [...notes, `Largest payment that could start on ${formatDate(on)} with only your proposal and the minimums: ${formatINR(positive(fromToday.amount))} more.`],
  };
}
