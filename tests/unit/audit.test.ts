// Regression tests for the audit findings. The CT numbers match the audit list.
import { describe, expect, it } from "vitest";
import { observationProblem, observationSchema, type StoredObservation } from "@/domain/evidence";
import { sum } from "@/domain/money";
import { simulate } from "@/domain/simulate";
import type { WireProfile } from "@/domain/schema";
import { draft, profileWith, rs, run, wire } from "./helpers";

type Edit = (p: WireProfile) => void;
const emergency = (p: WireProfile, rupees: number, on = "2026-12-25") => (p.stress.emergency = { on, amount: wire(rupees) });
const paidTo = (payments: { cardId: string; amount: bigint }[], cardId: string) =>
  sum(payments.filter((x) => x.cardId === cardId).map((x) => x.amount));
/** A transfer that only posts after Card A's due date, for the whole of Card A's balance. */
const lateFullPayment: Edit = (p) => {
  p.postingLagDays = 14;
  draft(p, 40000, 0);
};
/** A ₹20,000 surprise breaks the reserve on 26 December, yet a 40% goal still fits after salary. */
const breachThenGoal: Edit = (p) => {
  emergency(p, 20000);
  p.target = { usageBps: 4000, postedBy: "2026-12-31" };
};
const limitsFor = (edit: Edit) => {
  const r = run(edit);
  return { r, stress: [...r.stress.salary!.boundaries, ...r.stress.lag].map((b) => b.constraint) };
};

describe("payment timing", () => {
  it("CT-01 compares timing under the active delay", () => {
    const r = run((p) => {
      draft(p, 12500, 2500);
      p.stress.delayDays = 7;
    });
    expect(r.timing.cashRetained.until).toBe("2027-01-06");
  });

  it("CT-02 never recommends an early payment that overdraws the account", () => {
    const r = run((p) => draft(p, 25000, 0));
    expect(r.candidate.cash.deficit).toBeGreaterThan(0n);
    expect(r.timing.recommendation).not.toBe("pay_early");
    expect(r.timing.headline).toMatch(/below ₹0/);
  });

  it("CT-10 and CT-18 give no definitive advice when a due date is unknown", () => {
    expect(run((p) => void (p.cards[1].dueOn = null)).timing.recommendation).toBe("either");
  });
});

describe("goal planning", () => {
  it("CT-03 does not call a goal achievable when the forecast breaks the reserve", () => {
    const t = run(breachThenGoal).target;
    expect(["feasible", "met_already"]).not.toContain(t.status);
  });

  const afterDues: Edit = (p) => {
    draft(p, 0, 0);
    p.stress.delayDays = 7;
    p.target = { usageBps: 2000, postedBy: "2027-01-15" };
  };

  it("CT-04 counts minimum payments inside the target payment", () => {
    const t = run(afterDues).target;
    expect(t.required).toBe(rs(50000));
    expect(sum(t.schedule.map((x) => x.amount))).toBe(rs(50000));
    expect(t.additionalDues).toBe(0n);
  });

  it("CT-05 includes the earlier minimum payments in the schedule", () => {
    const t = run(afterDues).target;
    expect(t.schedule.filter((x) => x.kind === "minimum").map((x) => [x.cardId, x.initiateOn])).toEqual([
      ["A", "2027-01-03"],
      ["B", "2027-01-04"],
    ]);
  });
});

describe("payment schedules", () => {
  it("CT-06 does not offer as spare the cash the planned top-up will use", () => {
    const r = run((p) => emergency(p, 0, "2026-12-31"));
    const tightest = r.cycle.rows.filter((x) => x.date >= "2026-12-31").reduce((a, x) => (x.balance < a ? x.balance : a), rs(1e9));
    expect(r.stress.emergency.spareForReserve).toBe(tightest - rs(5000));
  });

  it("CT-07 never pays a card more than it owes, in any schedule", () => {
    for (const edit of [(p: WireProfile) => draft(p, 40000, 0, "2027-01-05"), lateFullPayment, (p: WireProfile) => (lateFullPayment(p), void (p.target = { usageBps: 0, postedBy: "2027-01-31" }))]) {
      const r = run(edit);
      for (const payments of [r.candidate.payments, r.cycle.payments, r.wait.payments, r.target.schedule])
        expect(paidTo(payments, "A")).toBeLessThanOrEqual(rs(40000));
    }
  });

  it("CT-08 keeps the minimum when the proposal posts after the due date", () => {
    const r = run((p) => {
      draft(p, 0, 2500, "2027-01-10");
      p.events.find((e) => e.id === "income-dec")!.amount = wire(24000);
    });
    for (const path of [r.candidate, r.cycle]) {
      const onTime = path.payments.filter((x) => x.cardId === "B" && x.postOn <= "2027-01-05");
      expect(sum(onTime.map((x) => x.amount))).toBeGreaterThanOrEqual(rs(1500));
    }
  });

  it("CT-12 asks for a change when the proposal would overpay", () => {
    const r = run((p) => draft(p, 40000, 0, "2027-01-05"));
    expect(r.repair.status).toBe("fix");
    expect(r.repair.proposed!.byCard).toEqual({ A: rs(38000), B: rs(2000) });
    expect(r.repair.result!.trimmed).toBe(0n);
  });

  it("CT-13 gives one answer for the same goal everywhere", () => {
    const r = run(breachThenGoal);
    const goal = r.stress.lag.find((b) => b.constraint === "target")!;
    expect(goal.alreadyFails).toBe(true);
  });
});

describe("missing information and labels", () => {
  it("CT-09 does not report a target as passing without credit limits", () => {
    const { stress } = limitsFor((p) => void (p.cards[1].limit = null));
    expect(stress).not.toContain("target");
  });

  it("CT-10 does not report minimums as passing without the amounts", () => {
    const { r, stress } = limitsFor((p) => void (p.cards[1].minimumDue = null));
    expect(stress).not.toContain("minimum");
    expect(r.target.status).toBe("blocked");
  });

  it("CT-15 does not say 'All to' when the money reaches two cards", () => {
    const r = run((p) => draft(p, 40000, 5000));
    expect(r.challenge!.options[0].label).toBe("Card A first, then the rest");
  });
});

describe("evidence order", () => {
  const profile = profileWith((p) => draft(p, 12500, 2500));
  const actions = simulate(profile).cycle.payments;
  const id = actions.find((a) => a.kind === "draft" && a.cardId === "A")!.id;
  const record = (type: "initiation" | "posting", rupees: number, on: string) =>
    observationSchema.parse({ type, actionId: id, amount: wire(rupees), on });
  const stored = (...data: ReturnType<typeof record>[]): StoredObservation[] =>
    data.map((d, i) => ({ id: `o${i}`, seq: i + 1, createdAt: "", data: d }));
  const started = stored(record("initiation", 1000, "2026-12-22"), record("initiation", 11500, "2026-12-28"));

  it("CT-11 rejects money posted before it was started", () => {
    expect(observationProblem(profile, actions, started, record("posting", 12500, "2026-12-23"))).not.toBeNull();
    expect(observationProblem(profile, actions, started, record("posting", 1000, "2026-12-23"))).toBeNull();
    expect(observationProblem(profile, actions, started, record("posting", 12500, "2026-12-29"))).toBeNull();
  });

  it("CT-11 also checks postings recorded out of order", () => {
    const later = [...started, ...stored(record("posting", 1000, "2026-12-29"))].map((o, i) => ({ ...o, seq: i + 1 }));
    expect(observationProblem(profile, actions, later, record("posting", 1000, "2026-12-23"))).toBeNull();
    expect(observationProblem(profile, actions, later, record("posting", 1500, "2026-12-23"))).not.toBeNull();
  });
});
