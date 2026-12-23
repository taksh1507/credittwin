// Scenario state: one shock is never lost, doubled or reset by changing something else.
import { describe, expect, it } from "vitest";
import { demoProfile } from "@/domain/demo";
import { carryShocks, splitBudget, standardSplits, testControls, withoutExpense, withoutShocks, withSplit, withStress, type WireSplit } from "@/domain/scenario";
import { parseProfile, toWire, type WireProfile } from "@/domain/schema";
import { simulate } from "@/domain/simulate";
import { wire } from "./helpers";

const BILL = { amount: wire(5000), on: "2026-12-25" };
const run = (p: WireProfile) => toWire(simulate(parseProfile(p)));

/** What a stress screen does when its correction is accepted: the engine's proposal for that exact scenario. */
function correct(scenario: WireProfile): WireProfile {
  const proposed = run(scenario).repair.proposed;
  return proposed ? withSplit(scenario, proposed.byCard as WireSplit) : scenario;
}

const allOnA = (p: WireProfile) => withSplit(p, standardSplits(p, p.draft.total)!.concentrate);
const lateSalary = (p: WireProfile, days = 7) => correct(withStress(p, days));
const extraBill = (p: WireProfile, bill = BILL) => correct(withStress(p, p.stress.delayDays, bill));

const summary = (p: WireProfile) => ({ A: p.draft.byCard.A, B: p.draft.byCard.B, total: p.draft.total, delay: p.stress.delayDays, expense: p.stress.emergency.amount });
const corrected = { A: wire(8500), B: wire(1500), total: wire(10000), delay: 7, expense: wire(5000) };

function expectSafe(p: WireProfile) {
  const path = run(p).candidate;
  expect(path.cash.reserveGap).toBe("0");
  expect(path.minimums.map((m) => m.status)).toEqual(["covered_by_draft", "covered_by_draft"]);
  expect(path.rows.find((r) => r.id === "income-dec")!.date).toBe("2027-01-06");
}

const salaryFirst = () => extraBill(lateSalary(allOnA(demoProfile())));
const billFirst = () => lateSalary(extraBill(allOnA(demoProfile())));

describe("changing one shock", () => {
  it("keeps the expense when only the delay is given", () => {
    const shocked = withStress(demoProfile(), 0, BILL);
    expect(withStress(shocked, 7).stress).toMatchObject({ delayDays: 7, emergency: BILL });
  });

  it("reaches the same safe plan in either order", () => {
    expect(summary(salaryFirst())).toEqual(corrected);
    expect(summary(billFirst())).toEqual(corrected);
    expectSafe(salaryFirst());
    expectSafe(billFirst());
  });

  it("edits one active shock without touching the other", () => {
    expect(withStress(salaryFirst(), 12).stress.emergency).toEqual(BILL);
    expect(extraBill(salaryFirst(), { ...BILL, amount: wire(2000) }).stress.delayDays).toBe(7);
  });

  it("removes only the chosen shock, or both", () => {
    const p = salaryFirst();
    expect(summary(withoutExpense(p))).toMatchObject({ delay: 7, expense: "0" });
    expect(summary(withStress(p, 0))).toMatchObject({ delay: 0, expense: wire(5000) });
    expect(withoutShocks(p).stress).toEqual({ ...demoProfile().stress });
  });

  it("does not stack a repeated correction", () => {
    const once = salaryFirst();
    let again = once;
    for (let i = 0; i < 3; i++) again = extraBill(lateSalary(again));
    expect(summary(again)).toEqual(corrected);
    // Testing the whole smaller budget on one card must not take the bill off a second time.
    expect(summary(extraBill(withSplit(once, { A: wire(10000), B: "0" })))).toEqual(corrected);
    const rows = run(again).candidate.rows;
    expect(rows.filter((r) => r.id === "emergency")).toHaveLength(1);
    expect(run(again).candidate.payments.filter((x) => x.kind === "draft")).toHaveLength(2);
  });

  it("follows the card's own minimum", () => {
    const p = demoProfile();
    p.cards[1].minimumDue = wire(1800);
    expect(summary(extraBill(lateSalary(allOnA(p))))).toEqual({ ...corrected, A: wire(8200), B: wire(1800) });
  });

  it("keeps shocks on a new budget and across a save", () => {
    const p = salaryFirst();
    expect(withSplit(p, splitBudget(p, wire(9000))!).stress).toEqual(p.stress);
    expect(toWire(parseProfile(p)).stress).toEqual(p.stress);
  });
});

describe("screen controls and rebuilt details", () => {
  const tried = { testDelay: 7, testExpense: { amount: wire(2000), on: "2026-12-28" } };

  it("shows the active shocks, and keeps what was being tried when there are none", () => {
    expect(testControls(withStress(demoProfile(), 10, BILL), tried)).toEqual({ testDelay: 10, testExpense: BILL });
    expect(testControls(demoProfile(), tried)).toEqual(tried);
  });

  it("carries shocks onto a plan rebuilt from edited details", () => {
    const active = withStress(demoProfile(), 7, BILL);
    expect(carryShocks(demoProfile(), active).stress).toEqual(active.stress);
    const noSalary = demoProfile();
    noSalary.stress.salaryEventId = null;
    expect(carryShocks(noSalary, active).stress.delayDays).toBe(0);
    const later = { ...demoProfile(), asOf: "2026-12-26" };
    expect(carryShocks(later, active).stress.emergency.amount).toBe("0");
  });
});
