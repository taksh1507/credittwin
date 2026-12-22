// Release audit regressions. Expected figures are worked by hand in the comments.
import { describe, expect, it } from "vitest";
import type { WireProfile } from "@/domain/schema";
import { draft, event, rs, run, wire } from "./helpers";

const noJanuary = (p: WireProfile) => (p.events = p.events.filter((e) => !e.id.endsWith("-jan")));

describe("R1 expense on the day salary arrives", () => {
  // Sample: ₹50,000 − ₹15,000 (22 Dec) − ₹6,000 − ₹24,000 = ₹5,000 carried into 30 Dec.
  // A 30 Dec expense is debited before that day's salary. Reserve ₹5,000: nothing spare, ₹5,000 above zero.
  const onPayday = (p: WireProfile) => (p.stress.emergency = { on: "2026-12-30", amount: "0" });

  it("counts the balance held before the salary credit", () => {
    const e = run((p) => (noJanuary(p), void onPayday(p))).stress.emergency;
    expect([e.spareForReserve, e.spareForZero, e.spareWithoutTopUp]).toEqual([0n, rs(5000), 0n]);
  });

  it("matches what happens when that expense is actually entered", () => {
    const r = run((p) => (noJanuary(p), void (p.stress.emergency = { on: "2026-12-30", amount: wire(5001) })));
    expect(r.cycle.cash.deficit).toBe(rs(1));
  });
});

describe("R2 early payment and the reserve", () => {
  // January cost of ₹45,500: ₹90,000 − ₹15,000 − ₹1,500 − ₹45,500 − ₹24,000 = ₹4,000 on 26 Jan,
  // ₹1,000 under the reserve on both schedules.
  const januaryBreach = (p: WireProfile) => void (event(p, "cost-jan").amount = wire(45500));

  it("never recommends paying early while the reserve is breached", () => {
    const r = run(januaryBreach);
    expect([r.cycle.cash.reserveGap, r.wait.cash.reserveGap, r.cycle.cash.deficit]).toEqual([rs(1000), rs(1000), 0n]);
    expect(r.timing.recommendation).toBe("wait");
    expect(r.timing.headline).toMatch(/reserve/);
  });

  it("does not present waiting as safe when waiting breaches the reserve too", () => {
    const t = run((p) => void (p.stress.emergency = { on: "2026-12-25", amount: wire(20000) })).timing;
    expect([t.recommendation, t.unresolved]).toEqual(["wait", true]);
    expect(t.reasons.join(" ")).toMatch(/Waiting does not make this safe/);
  });

  it("still recommends paying early when the reserve holds", () => {
    expect(run().timing.recommendation).toBe("pay_early");
  });
});

describe("R3 a goal already met is not the same as being safe", () => {
  // Sample usage is 70%, so a 90% goal needs no payment.
  const goal90 = (p: WireProfile) => (p.target = { usageBps: 9000, postedBy: "2026-12-31" });

  it("stays plainly met when every obligation is safe", () => {
    expect(run(goal90).target.status).toBe("met_already");
  });

  it.each<[string, (p: WireProfile) => void]>([
    ["the reserve is breached", (p) => void (p.stress.emergency = { on: "2026-12-25", amount: wire(50000) })],
    ["a card is overdue", (p) => void (p.cards[0].overdue = wire(1000))],
    ["a minimum cannot be posted in time", (p) => ((p.cards[0].dueOn = "2026-12-22"), draft(p, 0, 0))],
  ])("says so when %s", (_name, edit) => {
    const t = run((p) => (goal90(p), void edit(p))).target;
    expect(t.status).toBe("met_at_risk");
    expect(t.required).toBe(0n);
    expect(t.messages.join(" ")).toMatch(/not safe/i);
  });
});

describe("R4 billed amounts are paid before newer spending", () => {
  it("leaves no bill unpaid while paying another card's unbilled balance", () => {
    // ₹55,000 fits; only ₹10,000 of Card A and ₹30,000 of Card B are billed.
    const r = run((p) => void (p.cards[0].statementDue = wire(10000)));
    expect(r.cycle.final.unpaidBilled).toBe(0n);
  });
});

describe("R5 overdue amounts", () => {
  // Card A owes ₹5,000, ₹1,500 of it overdue. A proposal for the full ₹5,000 two days later would overpay.
  const overdue = (p: WireProfile) => {
    Object.assign(p.cards[0], { current: wire(5000), statementDue: wire(5000), minimumDue: wire(1500), overdue: wire(1500) });
    draft(p, 5000, 0, "2026-12-24");
  };

  it("does not overpay the card", () => {
    const r = run(overdue);
    for (const path of [r.candidate, r.cycle, r.wait])
      expect(path.payments.filter((x) => x.cardId === "A").reduce((a, x) => a + x.amount, 0n)).toBe(rs(5000));
    expect(r.repair.proposed?.byCard.A ?? rs(3500)).toBeLessThanOrEqual(rs(3500));
  });

  it("pays the overdue amount today even on the waiting schedule, and says so", () => {
    const r = run(overdue);
    expect(r.wait.payments.filter((x) => x.kind === "overdue").map((x) => [x.amount, x.initiateOn])).toEqual([[rs(1500), "2026-12-22"]]);
    expect(r.timing.reasons[0]).toMatch(/already overdue/);
  });
});
