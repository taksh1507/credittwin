import { describe, expect, it } from "vitest";
import { demoProfile, DEMO_SCORES } from "@/domain/demo";
import { observationProblem, type StoredObservation } from "@/domain/evidence";
import { remainingProfile } from "@/domain/replan";
import { concentrateSplit, sameSplit, splitBudget, standardSplits, withSplit, withStress } from "@/domain/scenario";
import { parseProfile, type WireProfile } from "@/domain/schema";
import { BUREAU, latestReportDate, scoreSchema, scoreSummary, type ScoreEntry } from "@/domain/scores";
import { simulate } from "@/domain/simulate";
import { rs, wire } from "./helpers";

const run = (p: WireProfile) => simulate(parseProfile(p));
const split = (a: number, b: number) => withSplit(demoProfile(), { A: wire(a), B: wire(b) });
const leftOnB = (p: WireProfile) => run(p).candidate.minimums.find((m) => m.cardId === "B")!.outstandingAfterDraft;

const entries: ScoreEntry[] = DEMO_SCORES.map((s, i) => ({ id: String(i), dataSet: "demo", bureau: BUREAU, ...s }));

describe("score entries", () => {
  it("reports only the difference between recorded entries", () => {
    expect(scoreSummary(entries)).toMatchObject({ change: "Up 6 points since November", delta: 6 });
    expect(scoreSummary(entries.slice(0, 3)).change).toBe("Down 2 points since October");
    expect(scoreSummary(entries.slice(0, 1)).delta).toBeNull();
    expect(scoreSummary([])).toMatchObject({ latest: null, change: null });
  });

  it("rejects future dates and values outside 300 to 900", () => {
    const entry = { dataSet: "personal", bureau: BUREAU, reportDate: latestReportDate("personal"), score: 700 };
    expect(scoreSchema.safeParse(entry).success).toBe(true);
    for (const bad of [{ reportDate: "2999-01-01" }, { score: 299 }, { score: 901 }, { score: 700.5 }, { bureau: "Other" }])
      expect(scoreSchema.safeParse({ ...entry, ...bad }).success, JSON.stringify(bad)).toBe(false);
  });
});

describe("scenario edits", () => {
  it("keeps the draft total equal to its parts and leaves the source untouched", () => {
    const source = demoProfile();
    const next = withSplit(source, { A: wire(13500), B: wire(1500) });
    expect(next.draft.total).toBe(wire(15000));
    expect(source.draft.byCard.A).toBe(wire(12500));
    expect(withStress(source, 7).stress).toMatchObject({ delayDays: 7, emergency: { amount: "0" } });
  });

  it("offers the two standard splits and splits a new budget", () => {
    const standard = standardSplits(demoProfile(), wire(15000))!;
    expect(standard).toMatchObject({ firstCardId: "A", concentrate: { A: wire(15000), B: "0" }, balance: { A: wire(12500), B: wire(2500) } });
    expect(sameSplit(standard.balance, demoProfile().draft.byCard as Record<string, string>, ["A", "B"])).toBe(true);
    const smaller = splitBudget(demoProfile(), wire(10000))!;
    expect(BigInt(smaller.A) + BigInt(smaller.B)).toBe(rs(10000));
    const slot = (cardId: string, balance: number) => ({ cardId, balance: rs(balance), limit: rs(50000) });
    expect(concentrateSplit([slot("A", 100), slot("B", 200)] as never, rs(250)).split).toEqual({ B: rs(200), A: rs(50) });
  });
});

describe("demo acceptance figures", () => {
  it("lands the suggested plan at 55% today and 15% after the salary-day payments", () => {
    const result = run(demoProfile());
    expect(result.candidate.snapshot.usage.balance).toBe(rs(55000));
    expect(result.cycle.final.usage.balance).toBe(rs(15000));
    expect(result.cycle.payments.filter((p) => p.kind === "top_up").map((p) => p.amount)).toEqual([rs(20000), rs(20000)]);
  });

  it("shows the one-rupee difference and its repair", () => {
    expect(leftOnB(split(13501, 1499))).toBe(rs(1));
    expect(leftOnB(split(13500, 1500))).toBe(0n);
    const repair = run(withStress(split(13501, 1499), 7)).repair;
    expect([repair.status, repair.moved]).toEqual(["fix", rs(1)]);
  });

  it("uses the reserve when everything goes to Card A and salary is a week late", () => {
    const late = run(withStress(split(15000, 0), 7));
    expect(late.candidate.cash.lowest).toBe(rs(3500));
    expect(run(withStress(split(12500, 2500), 7)).candidate.cash.reserveGap).toBe(0n);
  });

  it("leaves nothing after the EMI when a ₹5,000 bill is added", () => {
    const shocked = run(withStress(split(15000, 0), 0, { amount: wire(5000), on: "2026-12-25" }));
    expect(shocked.candidate.rows.find((r) => r.date === "2026-12-26" && r.type === "debit")!.balance).toBe(0n);
  });

  it("finds a 15% goal reachable with a late salary, counting the earlier minimums", () => {
    const p = withStress(demoProfile(), 7);
    p.target = { usageBps: 1500, postedBy: "2027-01-07" };
    const goal = run(p).target;
    expect(goal.status).toBe("feasible");
    expect(goal.schedule.reduce((a, x) => a + x.amount, 0n)).toBe(rs(55000));
  });

  it("needs ₹50,000 for a 20% goal", () => {
    const p = demoProfile();
    p.target = { usageBps: 2000, postedBy: "2027-01-07" };
    expect(run(p).target.required).toBe(rs(50000));
  });
});

describe("suggested payment", () => {
  it("keeps a later day the person chose", () => {
    const p = demoProfile();
    p.draft = { ...p.draft, initiateOn: "2026-12-31" };
    expect(run(p).suggestion.draft.initiateOn).toBe("2026-12-31");
  });
});

describe("corrections and replanning", () => {
  const profile = parseProfile(demoProfile());
  const actions = simulate(profile).cycle.payments;
  const stored = (data: unknown, seq: number) => ({ id: `o${seq}`, seq, createdAt: "2026-12-22T00:00:00Z", data }) as StoredObservation;
  const paid = stored({ type: "initiation", actionId: actions[0].id, amount: actions[0].amount, on: "2026-12-22" }, 1);

  it("does not plan money already sent a second time", () => {
    const left = remainingProfile(profile, actions, [paid]);
    expect(left.sent).toBe(actions[0].amount);
    expect(left.profile.openingCash).toBe(profile.openingCash - actions[0].amount);
    expect(left.profile.draft.total).toBe(0n);
    expect(left.needsFreshBalances).toBe(false);
  });

  it("forgets a withdrawn payment and only lets a record be withdrawn once", () => {
    const reversal = stored({ type: "reversal", targetId: "o1" }, 2);
    expect(remainingProfile(profile, actions, [paid, reversal]).sent).toBe(0n);
    expect(observationProblem(profile, actions, [paid, reversal], { type: "reversal", targetId: "o1" })).toMatchObject({ field: "targetId" });
  });

  it("keeps a payment while its posting record depends on it", () => {
    const posting = stored({ type: "posting", actionId: actions[0].id, amount: actions[0].amount, on: actions[0].postOn }, 2);
    expect(observationProblem(profile, actions, [paid, posting], { type: "reversal", targetId: "o1" })?.message).toMatch(/posting/i);
    expect(observationProblem(profile, actions, [paid, posting], { type: "reversal", targetId: "o2" })).toBeNull();
  });
});
