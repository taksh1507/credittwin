import { describe, expect, it } from "vitest";
import { balanceOn, draft, event, rs, run, wire } from "./helpers";

const delayed = (p: Parameters<NonNullable<Parameters<typeof run>[0]>>[0]) => {
  p.stress.delayDays = 7;
};

describe("flagship: same ₹15,000, different consequences", () => {
  it("starts at 70% with A at 80%, B at 60%", () => {
    const r = run();
    expect([r.health.usage.balance, r.health.usage.limit]).toEqual([rs(70000), rs(100000)]);
    expect(r.health.usage.perCard.map((c) => c.balance)).toEqual([rs(40000), rs(30000)]);
    expect(r.health.billed).toBe(rs(70000));
    expect(r.health.minimums).toBe(rs(3500));
  });

  it("delays only the first salary to 6 January", () => {
    const r = run(delayed);
    const incomes = r.candidate.rows.filter((x) => x.type === "income").map((x) => x.date);
    expect(incomes).toEqual(["2027-01-06", "2027-01-30"]);
    expect(r.challenge!.delayedTo).toBe("2027-01-06");
  });

  it("A-only needs ₹1,500 on B from the reserve; the split keeps ₹5,000", () => {
    const { options } = run().challenge!;
    const [concentrate, balance] = options;
    expect(concentrate.draft.byCard).toEqual({ A: rs(15000), B: 0n });
    expect(balance.draft.byCard).toEqual({ A: rs(12500), B: rs(2500) });
    expect(concentrate.path.snapshot.cards.map((c) => c.current)).toEqual([rs(25000), rs(30000)]);
    expect(balance.path.snapshot.cards.map((c) => c.current)).toEqual([rs(27500), rs(27500)]);
    for (const o of [concentrate, balance]) {
      expect(o.path.snapshot.usage.balance).toBe(rs(55000));
      expect(balanceOn(o.path.rows, "2026-12-26")).toBe(rs(5000));
    }
    const b = concentrate.path.minimums[1];
    expect([b.outstandingAfterDraft, b.status]).toEqual([rs(1500), "planned"]);
    expect(b.laterPayments).toEqual([{ amount: rs(1500), on: "2027-01-04" }]);
    expect(concentrate.path.cash.afterDues).toBe(rs(3500));
    expect(concentrate.path.cash.reserveGap).toBe(rs(1500));
    expect(concentrate.path.conflict).toEqual({ payMinimumReserveGap: rs(1500), keepReserveUnpaidMinimum: rs(1500) });
    expect(balance.path.minimums.every((m) => m.status === "covered_by_draft")).toBe(true);
    expect(balance.path.cash.afterDues).toBe(rs(5000));
    expect(balance.path.cash.reserveGap).toBe(0n);
  });

  it.each([
    [1499, 1],
    [1499.99, 0.01],
    [1500, 0],
  ])("moving ₹%s to B leaves ₹%s outstanding", (moved, left) => {
    const r = run((p) => {
      delayed(p);
      draft(p, 15000 - moved, moved);
    });
    expect(r.candidate.minimums[1].outstandingAfterDraft).toBe(rs(left));
    expect(r.candidate.cash.reserveGap).toBe(rs(left));
  });

  it("finds the smallest correction of exactly ₹1,500", () => {
    const { repair } = run(delayed);
    expect(repair.status).toBe("fix");
    expect(repair.proposed!.byCard).toEqual({ A: rs(13500), B: rs(1500) });
    expect(repair.moved).toBe(rs(1500));
    expect(repair.transfers).toEqual([{ from: "A", to: "B", amount: rs(1500) }]);
    expect(repair.original.byCard).toEqual({ A: rs(15000), B: 0n });
  });

  it("recalculates the correction when B's minimum changes to ₹1,800", () => {
    const { repair } = run((p) => {
      delayed(p);
      p.cards[1].minimumDue = wire(1800);
    });
    expect(repair.proposed!.byCard).toEqual({ A: rs(13200), B: rs(1800) });
    expect(repair.moved).toBe(rs(1800));
  });

  it("needs no correction when the salary arrives on time", () => {
    expect(run().repair.status).toBe("not_needed");
  });
});

describe("base cash and cycle choices", () => {
  it("has ₹15,000 early and ₹55,000 cycle capacity", () => {
    const r = run();
    expect(r.capacity.early).toBe(rs(15000));
    expect(r.capacity.cycle).toBe(rs(55000));
    expect(balanceOn(r.baseline.rows, "2026-12-26")).toBeGreaterThan(rs(0));
  });

  it("paying ₹25,000 before salary creates a ₹5,000 deficit on 26 December", () => {
    const r = run((p) => draft(p, 25000, 0));
    expect(balanceOn(r.candidate.rows, "2026-12-26")).toBe(rs(-5000));
    expect(r.candidate.cash.firstDeficit!.id).toBe("emi-dec");
  });

  it("replays the ₹55,000 plan through the January EMI", () => {
    const { cycle } = run((p) => draft(p, 0, 0));
    expect(cycle.totalPaid).toBe(rs(55000));
    expect(["2027-01-05", "2027-01-24", "2027-01-26"].map((d) => balanceOn(cycle.rows, d))).toEqual([rs(35000), rs(29000), rs(5000)]);
    expect(cycle.final.unpaidBilled).toBe(rs(15000));
  });

  it("tops up ₹40,000 after an early ₹15,000", () => {
    const { cycle } = run((p) => draft(p, 12500, 2500));
    const topUps = cycle.payments.filter((x) => x.kind === "top_up");
    expect(topUps.map((x) => [x.cardId, x.amount, x.initiateOn])).toEqual([
      ["A", rs(20000), "2026-12-30"],
      ["B", rs(20000), "2026-12-30"],
    ]);
  });

  it("can pay in full with ₹85,000 salary or without EMIs", () => {
    expect(run((p) => void (event(p, "income-dec").amount = wire(85000))).capacity.cycle).toBe(rs(70000));
    expect(run((p) => void (p.events = p.events.filter((e) => e.kind !== "emi"))).capacity.cycle).toBe(rs(70000));
  });

  it("compares three splits of ₹55,000 at 15% combined", () => {
    const { strategies } = run();
    expect(strategies.map((s) => [s.split.A, s.split.B])).toEqual([
      [rs(27500), rs(27500)],
      [rs(32500), rs(22500)],
      [rs(25000), rs(30000)],
    ]);
    for (const s of strategies) expect(s.usage.balance).toBe(rs(15000));
    expect(strategies[2].openStatements).toBe(1);
  });

  it("keeps bill and balance separate", () => {
    const r = run((p) => {
      p.cards[0].statementDue = wire(35000);
      draft(p, 0, 0);
    });
    expect(r.health.usage.balance).toBe(rs(70000));
    expect(r.health.billed).toBe(rs(65000));
    const equal = r.strategies.find((s) => s.id === "equal-usage")!;
    expect(equal.cards.reduce((a, c) => a + c.billed!, 0n)).toBe(rs(10000));
    expect(equal.cards.reduce((a, c) => a + c.unbilled!, 0n)).toBe(rs(5000));
  });
});

describe("reverse planning", () => {
  const goal = (bps: number, by: string, lag = 1) =>
    run((p) => {
      draft(p, 0, 0);
      p.target = { usageBps: bps, postedBy: by };
      p.postingLagDays = lag;
    }).target;

  it("20% by 23 December is short by ₹35,000", () => {
    const t = goal(2000, "2026-12-23");
    expect([t.required, t.maxByDate, t.gap, t.status]).toEqual([rs(50000), rs(15000), rs(35000), "not_by_date"]);
  });

  it("20% by 31 December works and leaves ₹10,000 after the January EMI", () => {
    const t = goal(2000, "2026-12-31");
    expect([t.status, t.earliestPosting, t.cashAfterHorizon]).toEqual(["feasible", "2026-12-31", rs(10000)]);
  });

  it("a two-day lag moves the earliest posting to 1 January", () => {
    expect(goal(2000, "2026-12-31", 2).earliestPosting).toBe("2027-01-01");
  });

  it("10% and 0% exceed the cycle cap", () => {
    expect([goal(1000, "2026-12-31").required, goal(1000, "2026-12-31").overCycleBy]).toEqual([rs(60000), rs(5000)]);
    expect([goal(0, "2026-12-31").required, goal(0, "2026-12-31").overCycleBy]).toEqual([rs(70000), rs(15000)]);
  });
});

describe("stress boundaries", () => {
  it("A-only tolerates five days of salary delay, not six", () => {
    const salary = run().stress.salary!.boundaries.find((b) => b.constraint === "reserve")!;
    expect([salary.lastPass!.value, salary.firstFail!.value]).toEqual([5, 6]);
  });

  it("one extra rupee on 25 December breaks the reserve", () => {
    const base = run((p) => draft(p, 12500, 2500));
    expect(base.stress.emergency.spareForReserve).toBe(0n);
    const r = run((p) => {
      draft(p, 12500, 2500);
      p.stress.emergency.amount = wire(1);
    });
    expect(balanceOn(r.candidate.rows, "2026-12-26")).toBe(rs(4999));
    expect(r.repair.proposed!.total).toBe(rs(14999));
  });

  it("waiting with a late salary pays minimums on 3 and 4 January", () => {
    const r = run((p) => {
      delayed(p);
      draft(p, 0, 0);
    });
    expect(r.candidate.payments.map((x) => [x.cardId, x.amount, x.initiateOn])).toEqual([
      ["A", rs(2000), "2027-01-03"],
      ["B", rs(1500), "2027-01-04"],
    ]);
    expect(balanceOn(r.candidate.rows, "2027-01-05")).toBe(rs(16500));
    expect(r.candidate.final.unpaidBilled).toBe(rs(66500));
    expect(r.cycle.totalPaid).toBe(rs(55000));
  });

  it("combined late salary and emergency", () => {
    const r = run((p) => {
      delayed(p);
      draft(p, 12500, 2500);
      p.stress.emergency.amount = wire(5000);
    });
    expect(balanceOn(r.candidate.rows, "2026-12-26")).toBe(0n);
    expect(r.capacity.early).toBe(rs(10000));
    expect(r.capacity.cycle).toBe(rs(50000));
    expect(r.repair.status).toBe("adjust_total");
    expect(r.repair.proposed!.byCard).toEqual({ A: rs(8500), B: rs(1500) });
    expect(r.repair.result!.snapshot.usage.balance).toBe(rs(60000));

    const repaired = run((p) => {
      delayed(p);
      draft(p, 8500, 1500);
      p.stress.emergency.amount = wire(5000);
    });
    expect(repaired.cycle.payments.filter((x) => x.kind === "top_up").reduce((a, x) => a + x.amount, 0n)).toBe(rs(40000));
    expect(repaired.cycle.final.unpaidBilled).toBe(rs(20000));
    expect(balanceOn(repaired.cycle.rows, "2027-01-26")).toBe(rs(5000));
  });
});

describe("waiting and reporting", () => {
  const timing = (review: string | null, edit?: Parameters<typeof run>[0]) =>
    run((p) => {
      draft(p, 12500, 2500);
      p.reviewOn = review;
      edit?.(p);
    }).timing;

  it("waiting pays ₹32,500 / ₹22,500 on 30 December", () => {
    const { wait } = run((p) => draft(p, 12500, 2500));
    expect(wait.payments.map((x) => [x.cardId, x.amount, x.initiateOn])).toEqual([
      ["A", rs(32500), "2026-12-30"],
      ["B", rs(22500), "2026-12-30"],
    ]);
  });

  it("estimates submission and processing dates", () => {
    const refs = timing("2027-01-10").references;
    const find = (on: string) => refs.find((r) => r.on === on)!;
    expect([find("2026-12-23").submitBy, find("2026-12-23").processedBy]).toEqual(["2026-12-27", "2026-12-30"]);
    expect([find("2026-12-31").submitBy, find("2026-12-31").processedBy]).toEqual(["2027-01-05", "2027-01-08"]);
  });

  it("is uncertain for 29 December, favours early for 1 January and waiting for 10 January", () => {
    expect(timing("2026-12-29").recommendation).toBe("no_difference");
    const jan1 = timing("2027-01-01");
    const ref = jan1.references.find((r) => r.on === jan1.relevant)!;
    expect([jan1.recommendation, ref.early.balance, ref.wait.balance]).toEqual(["pay_early", rs(55000), rs(70000)]);
    const jan10 = timing("2027-01-10");
    const later = jan10.references.find((r) => r.on === jan10.relevant)!;
    expect([jan10.recommendation, later.early.balance, later.wait.balance]).toEqual(["wait", rs(15000), rs(15000)]);
    expect(timing(null).recommendation).toBe("wait");
  });

  it("a two-day lag misses 23 December; unknown basis keeps the 70% alternative", () => {
    const slow = timing("2027-01-01", (p) => void (p.postingLagDays = 2));
    expect(slow.references.find((r) => r.on === "2026-12-23")!.early.balance).toBe(rs(70000));
    const unknown = timing("2027-01-01", (p) => void (p.balanceBasis = "unknown"));
    expect(unknown.reasons.join(" ")).toContain("70%");
  });
});
