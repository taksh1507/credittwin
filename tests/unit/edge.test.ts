// Boundary situations: missing data, late money, odd calendars and amounts beyond 32 bits.
import { describe, expect, it } from "vitest";
import { addDays, monthEnd } from "@/domain/date";
import { observationProblem, observationSchema, planProgress, type StoredObservation } from "@/domain/evidence";
import { formatINR, parseRupees } from "@/domain/money";
import { blankProfile, sampleProfile } from "@/domain/sample";
import { parseProfile, profileSchema } from "@/domain/schema";
import { simulate } from "@/domain/simulate";
import { referencesBetween } from "@/domain/timing";
import { draft, event, profileWith, rs, run, wire } from "./helpers";

describe("missing and shared data", () => {
  it("blocks utilisation when a limit is missing, without inventing one", () => {
    const r = run((p) => (p.cards[1].limit = null));
    expect(r.health.usage.status).toBe("blocked");
    expect(r.target.status).toBe("blocked");
  });

  it("counts a shared limit once", () => {
    const r = run((p) => (p.cards[1].limitGroup = "a"));
    expect(r.health.usage.limit).toBe(rs(50000));
  });

  it("rejects different figures for one shared limit", () => {
    const p = sampleProfile();
    p.cards[1].limitGroup = "a";
    p.cards[1].limit = wire(60000);
    expect(profileSchema.safeParse(p).success).toBe(false);
  });

  it("works with no score, no loan and no review date", () => {
    const r = run((p) => {
      p.score = null;
      p.reviewOn = null;
      p.events = p.events.filter((e) => e.kind !== "emi");
    });
    expect(r.candidate.rows.some((x) => x.label === "Loan EMI")).toBe(false);
    expect(r.timing.recommendation).toBe("wait");
  });

  it("cannot check a correction without a due date", () => {
    const r = run((p) => (p.cards[1].dueOn = null));
    expect(r.repair.status).toBe("unavailable");
    expect(r.candidate.minimums[1].status).toBe("unknown");
  });

  it("calculates a blank profile", () => {
    expect(() => simulate(parseProfile(blankProfile()))).not.toThrow();
  });
});

describe("late, overdue and unaffordable", () => {
  it("schedules an overdue amount today", () => {
    const r = run((p) => (p.cards[1].overdue = wire(500)));
    const overdue = r.candidate.payments.find((x) => x.kind === "overdue")!;
    expect([overdue.amount, overdue.initiateOn]).toEqual([rs(500), "2026-12-22"]);
  });

  it("marks a minimum late when posting cannot meet the due date", () => {
    const r = run((p) => {
      p.cards[1].dueOn = "2026-12-23";
      p.postingLagDays = 3;
    });
    expect(r.candidate.minimums[1].status).toBe("late");
  });

  it("says a correction is impossible when cash cannot reach the minimums", () => {
    const r = run((p) => {
      p.openingCash = "0";
      p.events = [];
      p.stress.salaryEventId = null;
      draft(p, 0, 0);
    });
    expect(r.repair.status).toBe("impossible");
    expect(r.candidate.cash.deficit).toBe(rs(3500));
  });

  it("schedules only the unpaid part of a partly covered minimum", () => {
    const r = run((p) => draft(p, 14500, 500));
    expect(r.candidate.payments.filter((x) => x.kind === "minimum").map((x) => x.amount)).toEqual([rs(1000)]);
  });
});

describe("same day, calendars and sizes", () => {
  it("applies debits, then income, then card payments on one day", () => {
    const r = run((p) => {
      event(p, "cost-dec").on = "2026-12-30";
      draft(p, 0, 0, "2026-12-30");
      p.draft = { initiateOn: "2026-12-30", total: wire(100), byCard: { A: wire(100), B: "0" } };
    });
    const day = r.candidate.rows.filter((x) => x.date === "2026-12-30").map((x) => x.type);
    expect(day).toEqual(["debit", "income", "payment"]);
  });

  it("handles month, year and leap-year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(monthEnd("2027-02-10")).toBe("2027-02-28");
    expect(monthEnd("2028-02-10")).toBe("2028-02-29");
    expect(referencesBetween("2028-02-24", "2028-03-09").map((r) => r.on)).toEqual(["2028-02-29", "2028-03-09"]);
  });

  it("rejects an impossible date", () => {
    const p = sampleProfile();
    p.cards[0].dueOn = "2027-02-29";
    expect(profileSchema.safeParse(p).success).toBe(false);
  });

  it("evens out unequal limits by ratio, not by rupees", () => {
    const r = run((p) => (p.cards[1].limit = wire(100000)));
    const [a, b] = r.challenge!.options[1].path.snapshot.cards.map((c) => c.current);
    expect(a + b).toBe(rs(55000));
    expect(a).toBeLessThan(rs(27500));
  });

  it("reports usage above 100% when a card is over its limit", () => {
    const r = run((p) => {
      p.cards[0].current = wire(60000);
      p.cards[0].statementDue = wire(60000);
    });
    expect(r.health.usage.perCard[0].balance).toBeGreaterThan(r.health.usage.perCard[0].limit!);
  });

  it("stays exact far beyond signed 32-bit paise", () => {
    const big = 3_000_000_000; // ₹300 crore
    const p = profileWith((x) => {
      x.openingCash = wire(big);
      x.cards[0] = { ...x.cards[0], limit: wire(big), current: wire(big), statementDue: wire(big) };
    });
    const r = simulate(p);
    expect(r.health.usage.balance).toBe(rs(big) + rs(30000));
    expect(parseRupees("3000000000.01")).toBe(300000000001n);
    expect(formatINR(300000000001n)).toBe("₹3,00,00,00,000.01");
  });

  it("rejects duplicate event IDs", () => {
    const p = sampleProfile();
    p.events.push({ ...p.events[0] });
    expect(profileSchema.safeParse(p).success).toBe(false);
  });
});

describe("evidence with partial and late payments", () => {
  const profile = profileWith((p) => draft(p, 12500, 2500));
  const actions = simulate(profile).cycle.payments;
  const first = actions.find((a) => a.kind === "draft" && a.cardId === "A")!;
  const stored = (seq: number, data: unknown): StoredObservation => ({ id: `o${seq}`, seq, createdAt: "", data: observationSchema.parse(data) });

  it("tracks a partial, then late, posting", () => {
    const records = [
      stored(1, { type: "initiation", actionId: first.id, amount: wire(12500), on: "2026-12-22" }),
      stored(2, { type: "posting", actionId: first.id, amount: wire(2000), on: "2026-12-23" }),
    ];
    expect(planProgress(profile, actions, records).actions.find((a) => a.actionId === first.id)!.status).toBe("partly_posted");
    records.push(stored(3, { type: "posting", actionId: first.id, amount: wire(10500), on: "2026-12-28" }));
    expect(planProgress(profile, actions, records).actions.find((a) => a.actionId === first.id)!.status).toBe("posted_late");
  });

  it("refuses to post money that was never started", () => {
    const next = observationSchema.parse({ type: "posting", actionId: first.id, amount: wire(1), on: "2026-12-23" });
    expect(observationProblem(profile, actions, [], next)?.message).toContain("started");
  });
});
