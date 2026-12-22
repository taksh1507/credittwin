// Fictional sample data. Amounts are paise strings. Used by the demo seed and tests only.
import type { WireProfile } from "./schema";

const event = (id: string, kind: "essential" | "emi" | "salary", on: string, amount: string) => ({
  id,
  kind,
  on,
  amount,
});

export function sampleProfile(): WireProfile {
  return {
    displayName: "Asha",
    asOf: "2026-12-22",
    reviewOn: "2027-01-01",
    currency: "INR",
    timeZone: "Asia/Kolkata",
    openingCash: "5000000",
    reserve: "500000",
    postingLagDays: 1,
    balanceBasis: "posted_by_reference_date",
    events: [
      event("cost-dec", "essential", "2026-12-24", "600000"),
      event("emi-dec", "emi", "2026-12-26", "2400000"),
      event("income-dec", "salary", "2026-12-30", "7000000"),
      event("cost-jan", "essential", "2027-01-24", "600000"),
      event("emi-jan", "emi", "2027-01-26", "2400000"),
      event("income-jan", "salary", "2027-01-30", "7000000"),
    ],
    cards: [
      {
        id: "A",
        limitGroup: "a",
        limit: "5000000",
        current: "4000000",
        statementDue: "4000000",
        minimumDue: "200000",
        overdue: "0",
        dueOn: "2027-01-04",
        lastReportedOn: "2026-12-16",
        reportedBalance: "4000000",
        balanceIncludesShared: false,
      },
      {
        id: "B",
        limitGroup: "b",
        limit: "5000000",
        current: "3000000",
        statementDue: "3000000",
        minimumDue: "150000",
        overdue: "0",
        dueOn: "2027-01-05",
        lastReportedOn: "2026-12-16",
        reportedBalance: "3000000",
        balanceIncludesShared: false,
      },
    ],
    target: { usageBps: 2000, postedBy: "2026-12-31" },
    draft: { initiateOn: "2026-12-22", total: "1500000", byCard: { A: "1500000", B: "0" } },
    stress: { salaryEventId: "income-dec", delayDays: 0, emergency: { on: "2026-12-25", amount: "0" } },
    score: null,
  };
}

export function blankProfile(): WireProfile {
  return {
    ...sampleProfile(),
    displayName: "My plan",
    reviewOn: null,
    openingCash: "0",
    reserve: "0",
    events: [],
    cards: [
      {
        id: "A",
        limitGroup: "a",
        limit: null,
        current: "0",
        statementDue: null,
        minimumDue: null,
        overdue: "0",
        dueOn: null,
        lastReportedOn: null,
        reportedBalance: null,
        balanceIncludesShared: false,
      },
    ],
    target: null,
    draft: { initiateOn: "2026-12-22", total: "0", byCard: { A: "0" } },
    stress: { salaryEventId: null, delayDays: 0, emergency: { on: "2026-12-25", amount: "0" } },
  };
}
