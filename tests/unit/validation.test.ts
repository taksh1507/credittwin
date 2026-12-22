// Scenario validation with figures worked by hand, independently of the engine.
//
// Sample timeline: ₹50,000 cash, ₹5,000 reserve. 24 Dec −6,000 · 26 Dec −24,000 · 30 Dec +70,000 ·
// 24 Jan −6,000 · 26 Jan −24,000 · 30 Jan +70,000. Card A owes 40,000 (min 2,000, due 4 Jan);
// Card B owes 30,000 (min 1,500, due 5 Jan).
import { describe, expect, it } from "vitest";
import { observationProblem, observationSchema, planProgress, type StoredObservation } from "@/domain/evidence";
import { sum } from "@/domain/money";
import { profileSchema, type WireProfile } from "@/domain/schema";
import { sampleProfile } from "@/domain/sample";
import { simulate } from "@/domain/simulate";
import { referenceFor, referencesBetween } from "@/domain/timing";
import { draft, event, profileWith, rs, run, wire } from "./helpers";

const onB = (payments: { cardId: string; amount: bigint; kind: string; initiateOn: string }[]) =>
  payments.filter((p) => p.cardId === "B").map((p) => [p.kind, p.amount, p.initiateOn]);

describe("cash", () => {
  it("zero cash with no income covers nothing", () => {
    const r = run((p) => ((p.openingCash = "0"), (p.reserve = "0"), (p.events = []), (p.stress.salaryEventId = null), void draft(p, 0, 0)));
    expect([r.capacity.early, r.capacity.cycle]).toEqual([0n, 0n]);
    expect(r.candidate.cash.deficit).toBe(rs(3500));
    expect(r.candidate.minimums.map((m) => m.status)).toEqual(["unfunded", "unfunded"]);
    expect(r.timing.recommendation).not.toBe("pay_early");
  });

  it("insufficient cash shows the shortfall and no early room", () => {
    const r = run((p) => (p.openingCash = wire(20000)));
    // 20,000 − 15,000 − 6,000 − 24,000 = −25,000.
    expect([r.capacity.early, r.candidate.cash.deficit]).toEqual([0n, rs(25000)]);
    expect(r.timing.recommendation).not.toBe("pay_early");
  });

  it("a 7-day salary delay leaves ₹3,500 after Card B's minimum", () => {
    const r = run((p) => (p.stress.delayDays = 7));
    // 5,000 before salary; B's 1,500 minimum leaves 3,500, which is 1,500 under the reserve.
    expect([r.candidate.cash.lowest, r.candidate.cash.reserveGap]).toEqual([rs(3500), rs(1500)]);
  });

  it("a ₹5,000 expense empties the account on 26 December", () => {
    const r = run((p) => (p.stress.emergency.amount = wire(5000)));
    expect([r.candidate.cash.lowest, r.candidate.cash.lowestOn]).toEqual([0n, "2026-12-26"]);
  });
});

describe("same day", () => {
  it("debits an EMI before the salary that arrives that day", () => {
    const r = run((p) => (event(p, "emi-dec").on = "2026-12-30"));
    // 50,000 − 15,000 − 6,000 − 24,000 = 5,000 before salary, exactly the reserve.
    expect(r.candidate.cash.lowest).toBe(rs(5000));
    expect(r.candidate.cash.reserveGap).toBe(0n);
  });

  it("lets a card payment use the salary of the same day, and marks it conditional", () => {
    const r = run();
    const rows = r.cycle.rows.filter((x) => x.date === "2026-12-30");
    expect(rows.map((x) => x.type)).toEqual(["income", "payment", "payment"]);
    expect(rows.filter((x) => x.type === "payment").every((x) => x.conditional)).toBe(true);
  });
});

describe("full cycle", () => {
  it("pays ₹55,000 and still protects the January EMI and reserve", () => {
    const r = run();
    // After salary: 75,000. January needs 30,000 plus the 5,000 reserve, so 55,000 in total less 15,000 paid.
    expect(sum(r.cycle.payments.map((p) => p.amount))).toBe(rs(55000));
    expect(r.cycle.cash.lowest).toBe(rs(5000));
    expect(r.cycle.final.unpaidBilled).toBe(rs(15000));
  });

  it("waiting ends with the same balances as paying early", () => {
    const r = run();
    expect(r.wait.final.cards.map((c) => c.current)).toEqual(r.cycle.final.cards.map((c) => c.current));
  });
});

describe("report information", () => {
  it.each<[string, (p: WireProfile) => void]>([
    ["statement above current balance", (p) => (p.cards[0].statementDue = wire(40001))],
    ["minimum above statement", (p) => (p.cards[0].minimumDue = wire(40001))],
    ["overdue above minimum", (p) => (p.cards[0].overdue = wire(2001))],
    ["different limits on a shared limit", (p) => ((p.cards[1].limitGroup = "a"), (p.cards[1].limit = wire(1)))],
    ["a payment above the balance", (p) => draft(p, 40001, 0)],
    ["a fractional paise amount", (p) => (p.openingCash = "1.5")],
    ["a negative amount", (p) => (p.openingCash = "-1")],
    ["an impossible date", (p) => (p.cards[0].dueOn = "2027-02-29")],
  ])("rejects %s", (_name, edit) => {
    const p = sampleProfile();
    edit(p);
    expect(profileSchema.safeParse(p).success).toBe(false);
  });

  it("withholds utilisation without a limit and never treats it as zero", () => {
    const r = run((p) => (p.cards[0].limit = null));
    expect(r.health.usage.status).toBe("blocked");
    expect(r.target.status).toBe("blocked");
  });

  it("counts a shared limit once", () => {
    const r = run((p) => (p.cards[1].limitGroup = "a"));
    // 70,000 owed on one 50,000 limit.
    expect([r.health.usage.balance, r.health.usage.limit]).toEqual([rs(70000), rs(50000)]);
  });

  it("blocks utilisation when the shared balance is repeated", () => {
    const r = run((p) => ((p.cards[1].limitGroup = "a"), (p.cards[1].balanceIncludesShared = true)));
    expect(r.health.usage.status).toBe("blocked");
  });

  it("separates the billed amount from newer spending", () => {
    const r = run((p) => (p.cards[0].statementDue = wire(10000)));
    // 10,000 + 30,000 billed, all of it affordable within 55,000.
    expect(r.health.billed).toBe(rs(40000));
    expect(r.cycle.final.unpaidBilled).toBe(0n);
  });
});

describe("posting and reporting dates", () => {
  it("starts a minimum early enough for the posting delay", () => {
    const r = run((p) => (p.postingLagDays = 3));
    expect(onB(r.candidate.payments)).toEqual([["minimum", rs(1500), "2027-01-02"]]);
  });

  it("reports a minimum as late when it can no longer post", () => {
    const r = run((p) => (p.cards[1].dueOn = "2026-12-22"));
    expect(r.candidate.minimums[1].status).toBe("late");
  });

  it.each([
    ["2026-12-23", "2026-12-27", "2026-12-30", false],
    ["2026-12-31", "2027-01-05", "2027-01-08", true],
    ["2027-02-28", "2027-03-05", "2027-03-08", true],
    ["2028-02-29", "2028-03-05", "2028-03-08", true],
  ])("reference %s is submitted %s and processed %s", (on, submitBy, processedBy, fullFile) => {
    expect(referenceFor(on)).toEqual({ on, submitBy, processedBy, fullFile });
  });

  it("crosses the year end without skipping a date", () => {
    expect(referencesBetween("2026-12-23", "2027-01-16").map((r) => r.on)).toEqual(["2026-12-23", "2026-12-31", "2027-01-09", "2027-01-16"]);
  });

  it("does not suggest paying early when the review is too close", () => {
    expect(run((p) => (p.reviewOn = "2026-12-29")).timing.recommendation).toBe("no_difference");
  });
});

describe("follow-up evidence", () => {
  const profile = profileWith();
  const actions = simulate(profile).cycle.payments;
  const id = actions.find((a) => a.kind === "draft")!.id;
  const note = (data: object, seq: number): StoredObservation => ({ id: `o${seq}`, seq, createdAt: "", data: observationSchema.parse(data) });
  const started = note({ type: "initiation", actionId: id, amount: wire(15000), on: "2026-12-22" }, 1);
  const part = note({ type: "posting", actionId: id, amount: wire(5000), on: "2026-12-23" }, 2);

  it("tracks a partial posting and refuses more than was started", () => {
    const progress = planProgress(profile, actions, [started, part]).actions.find((a) => a.actionId === id)!;
    expect([progress.status, progress.remainingToPost]).toEqual(["partly_posted", rs(10000)]);
    const over = observationSchema.parse({ type: "posting", actionId: id, amount: wire(10001), on: "2026-12-24" });
    expect(observationProblem(profile, actions, [started, part], over)).not.toBeNull();
  });

  const balance = (rupees: number, reportedOn: string, viewedOn: string) =>
    note({ type: "balance", cardId: "A", balance: wire(rupees), reportedOn, viewedOn, source: "report" }, 3);
  const status = (item: StoredObservation) => planProgress(profile, actions, [started, part, item]).timeline[2].assessment.status;

  it("does not call an old record a discrepancy", () => {
    expect(status(balance(40000, "2026-12-16", "2026-12-24"))).toBe("await_newer");
  });

  it("asks about an unconfirmed payment before calling a difference an error", () => {
    expect(status(balance(40000, "2026-12-23", "2026-12-30"))).toBe("pending_posting");
  });

  it("never attributes a score change to the plan", () => {
    const scores = [700, 750].map((value, i) => note({ type: "score", value, bureau: "CIBIL", observedOn: `2027-0${i + 1}-01` }, i + 1));
    expect(planProgress(profile, actions, scores).timeline[1].assessment.message).toMatch(/cannot be identified/);
  });

  it("makes no score promise in any generated text", () => {
    const text = JSON.stringify(run(), (_k, v) => (typeof v === "bigint" ? v.toString() : v));
    expect(text).not.toMatch(/score (will|should) |guarantee|boost your score|improve your score/i);
  });
});
