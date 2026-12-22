import { describe, expect, it } from "vitest";
import { emptyForm, fromProfile, problems, toProfile, type Form } from "@/components/start/form";
import { sampleProfile } from "@/domain/sample";
import { parseProfile } from "@/domain/schema";
import { simulate } from "@/domain/simulate";

const filled = (): Form => ({
  ...emptyForm(),
  cash: "50000",
  reserve: "5000",
  money: [{ key: "1", kind: "salary", amount: "70000", on: "2027-01-30", monthly: true }],
  cards: [{ id: "A", name: "HDFC", owed: "40000", limit: "50000", bill: "", minimum: "2000", dueOn: "2027-02-04", overdue: "", paid: "", sharesWith: "", combined: false }],
});
const base = { ...sampleProfile(), asOf: "2027-01-10" };

describe("questions to engine input", () => {
  it("turns answers into a valid profile and repeats monthly items", () => {
    const profile = toProfile(filled(), base);
    parseProfile(profile);
    expect(profile.events.map((e) => e.on)).toEqual(["2027-01-30", "2027-02-28"]);
    expect(profile.cards[0]).toMatchObject({ name: "HDFC", current: "4000000", statementDue: "4000000", limit: "5000000" });
    expect([profile.reviewOn, profile.target, profile.score]).toEqual([null, null, null]);
  });

  it("splits an amount the person chose", () => {
    const profile = toProfile({ ...filled(), mode: "own", own: "15000" }, base);
    expect(profile.draft).toMatchObject({ total: "1500000", byCard: { A: "1500000" } });
  });

  it("keeps the figures and the unasked details when editing", () => {
    const sample = sampleProfile();
    const again = toProfile(fromProfile(sample), sample, true);
    expect(again.cards.map((c) => [c.current, c.minimumDue, c.lastReportedOn, c.reportedBalance])).toEqual(
      sample.cards.map((c) => [c.current, c.minimumDue, c.lastReportedOn, c.reportedBalance]),
    );
    const money = (p: typeof sample) => p.events.map((e) => `${e.kind} ${e.on} ${e.amount}`).sort();
    expect(money(again)).toEqual(money(sample));
    expect(simulate(parseProfile(again)).suggestion).toEqual(simulate(parseProfile(sample)).suggestion);
  });

  it("says in words what is missing", () => {
    expect(problems(emptyForm(), 0, "2027-01-10")).toEqual(["Enter the money in your bank."]);
    expect(problems(emptyForm(), 1, "2027-01-10")).toEqual([]);
    expect(problems(emptyForm(), 2, "2027-01-10")).toContain("Pick the due date of card 1.");
    expect(problems({ ...filled(), mode: "own", own: "90000" }, 3, "2027-01-10")[0]).toContain("more than you owe");
  });
});
