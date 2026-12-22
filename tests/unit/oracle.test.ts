// Replays the engine's own schedules through a second, deliberately simple ledger and checks that
// nothing described as safe is unsafe. Profiles are generated from a fixed seed.
import { describe, expect, it } from "vitest";
import { sum } from "@/domain/money";
import { profileSchema, type WireProfile } from "@/domain/schema";
import { sampleProfile } from "@/domain/sample";
import { simulate } from "@/domain/simulate";
import type { Payment, Profile } from "@/domain/types";
import { wire } from "./helpers";

let seed = 20261222;
const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
const DATES = ["2026-12-22", "2026-12-24", "2026-12-26", "2026-12-30", "2027-01-04", "2027-01-06", "2027-01-24", "2027-01-30"];
const day = (from = 0) => DATES[from + rand(DATES.length - from)];

function generate(): WireProfile {
  const p = sampleProfile();
  p.openingCash = wire(rand(17) * 5000);
  p.reserve = wire(rand(3) * 5000);
  p.postingLagDays = rand(4);
  for (const e of p.events) {
    e.amount = wire(rand(12) * (e.kind === "salary" ? 8000 : 3000));
    if (rand(3) === 0) e.on = day(1);
  }
  for (const c of p.cards) {
    const owed = 5000 * (1 + rand(8));
    const minimum = Math.min(owed, 500 * rand(6));
    c.current = c.statementDue = wire(owed);
    c.minimumDue = wire(minimum);
    c.overdue = wire(rand(8) === 0 ? minimum : 0);
    c.dueOn = day();
  }
  const [a, b] = p.cards.map((c) => Number(BigInt(c.current) / 100n));
  const toA = 500 * rand(a / 500 + 1);
  const toB = 500 * rand(b / 500 + 1);
  p.draft = { initiateOn: rand(4) === 0 ? day(1) : "2026-12-22", total: wire(toA + toB), byCard: { A: wire(toA), B: wire(toB) } };
  p.stress = { salaryEventId: "income-dec", delayDays: rand(3) === 0 ? rand(10) : 0, emergency: { on: day(), amount: wire(rand(3) === 0 ? rand(5) * 5000 : 0) } };
  p.target = { usageBps: rand(11) * 1000, postedBy: day(1) };
  p.reviewOn = rand(3) === 0 ? null : "2027-01-01";
  return p;
}

/** Second implementation of the cash rules: debits, then income, then card payments. */
function lowest(profile: Profile, payments: Payment[], extra?: { on: string; amount: bigint }) {
  const events = profile.events.map((e) => ({ ...e, on: e.id === profile.stress.salaryEventId ? plus(e.on, profile.stress.delayDays) : e.on }));
  const moves = events.map((e) => ({ on: e.on, order: e.kind === "salary" ? 1 : 0, by: e.kind === "salary" ? e.amount : -e.amount }));
  for (const x of [profile.stress.emergency, ...(extra ? [extra] : [])]) moves.push({ on: x.on, order: 0, by: -x.amount });
  for (const x of payments) moves.push({ on: x.initiateOn, order: 2, by: -x.amount });
  moves.sort((a, b) => a.on.localeCompare(b.on) || a.order - b.order);
  let balance = profile.openingCash;
  let low = balance;
  for (const m of moves) if ((balance += m.by) < low) low = balance;
  return low;
}
const plus = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
const minimumsPaid = (profile: Profile, payments: Payment[]) =>
  profile.cards.every((c) => sum(payments.filter((x) => x.cardId === c.id && x.postOn <= c.dueOn!).map((x) => x.amount)) >= c.minimumDue!);

describe("independent replay of generated profiles", () => {
  const cases: [Profile, ReturnType<typeof simulate>][] = [];
  while (cases.length < 600) {
    const parsed = profileSchema.safeParse(generate());
    if (parsed.success) cases.push([parsed.data as Profile, simulate(parsed.data as Profile)]);
  }
  /** Indexes of cases that break a rule, so a failure names them. */
  const broken = (rule: (p: Profile, r: ReturnType<typeof simulate>) => boolean) =>
    cases.flatMap(([p, r], i) => (rule(p, r) ? [] : [i])).slice(0, 5);

  it("never pays a card more than it owes", () => {
    expect(broken((p, r) => [r.candidate.payments, r.cycle.payments, r.wait.payments, r.target.schedule].every((list) =>
      p.cards.every((c) => sum(list.filter((x) => x.cardId === c.id).map((x) => x.amount)) <= c.current)))).toEqual([]);
  });

  it("reports the same lowest cash as the second ledger", () => {
    expect(broken((p, r) => [r.candidate, r.cycle, r.wait].every((path) => path.cash.lowest === lowest(p, path.payments)))).toEqual([]);
  });

  it("only advises paying early when cash, reserve and minimums hold", () => {
    expect(broken((p, r) => r.timing.recommendation !== "pay_early" || (lowest(p, r.cycle.payments) >= p.reserve && minimumsPaid(p, r.cycle.payments)))).toEqual([]);
  });

  it("only calls a goal reachable or safely met when its schedule is safe", () => {
    expect(broken((p, r) => {
      const list = r.target.status === "feasible" ? r.target.schedule : r.target.status === "met_already" ? r.candidate.payments.filter((x) => x.kind !== "draft") : null;
      if (!list) return true;
      // For an already met goal the proposal is ignored, so rebuild the minimums without it.
      const payments = r.target.status === "met_already" ? simulate({ ...p, draft: { initiateOn: p.asOf, total: 0n, byCard: {} } }).candidate.payments : list;
      return lowest(p, payments) >= p.reserve && minimumsPaid(p, payments);
    })).toEqual([]);
  });

  it("states emergency room that is exact to the paisa", () => {
    expect(broken((p, r) => {
      const { on, spareForReserve, spareForZero } = r.stress.emergency;
      const at = (amount: bigint) => lowest(p, r.cycle.payments, { on, amount });
      const exact = (spare: bigint | null, floor: bigint) => (spare === null ? at(0n) < floor : at(spare) >= floor && at(spare + 1n) < floor);
      return exact(spareForReserve, p.reserve) && exact(spareForZero, 0n);
    })).toEqual([]);
  });

  it("only offers repairs that hold", () => {
    expect(broken((p, r) => r.repair.status !== "fix" || (lowest(p, r.repair.result!.payments) >= p.reserve && minimumsPaid(p, r.repair.result!.payments)))).toEqual([]);
  });

  it("covers a useful spread of outcomes", () => {
    const seen = (key: (r: ReturnType<typeof simulate>) => string) => new Set(cases.map(([, r]) => key(r))).size;
    expect(seen((r) => r.timing.recommendation)).toBeGreaterThanOrEqual(3);
    expect(seen((r) => r.target.status)).toBeGreaterThanOrEqual(5);
    expect(seen((r) => r.repair.status)).toBeGreaterThanOrEqual(3);
    expect(cases.filter(([, r]) => r.stress.emergency.spareForReserve !== null).length).toBeGreaterThan(20);
  });
});

describe("suggested payment", () => {
  it("is only called safe when the second ledger agrees", { timeout: 180_000 }, () => {
    let checked = 0;
    for (let i = 0; i < 900; i++) {
      const parsed = profileSchema.safeParse(generate());
      if (!parsed.success) continue;
      const p = parsed.data as Profile;
      const { suggestion } = simulate(p);
      if (!suggestion.safe) continue;
      checked++;
      const after = simulate({ ...p, draft: suggestion.draft }).candidate.payments;
      expect([lowest(p, after) >= p.reserve, minimumsPaid(p, after)]).toEqual([true, true]);
    }
    expect(checked).toBeGreaterThan(20);
  });
});
