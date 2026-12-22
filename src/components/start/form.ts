// The questions a person can answer, and how they become the engine's input.
import { addDays, monthEnd } from "@/domain/date";
import { formatINR, parseRupees, toRupeeInput } from "@/domain/money";
import { parseProfile, type WireProfile } from "@/domain/schema";
import { splitAmount } from "@/domain/suggest";

export interface MoneyRow {
  key: string;
  kind: WireProfile["events"][number]["kind"];
  amount: string;
  on: string;
  monthly: boolean;
}

export interface CardRow {
  id: string;
  name: string;
  owed: string;
  limit: string;
  bill: string;
  minimum: string;
  dueOn: string;
  overdue: string;
}

export interface Form {
  cash: string;
  reserve: string;
  money: MoneyRow[];
  cards: CardRow[];
  mode: "suggest" | "own";
  own: string;
}

export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const newKey = () => Math.random().toString(36).slice(2, 10);
export const moneyRow = (kind: MoneyRow["kind"]): MoneyRow => ({ key: newKey(), kind, amount: "", on: "", monthly: true });
export const cardRow = (id: string): CardRow => ({ id, name: "", owed: "", limit: "", bill: "", minimum: "", dueOn: "", overdue: "" });

export const emptyForm = (): Form => ({
  cash: "",
  reserve: "",
  money: [moneyRow("salary"), moneyRow("essential"), moneyRow("emi")],
  cards: [cardRow("A")],
  mode: "suggest",
  own: "",
});

/** An item that repeats on the same day next month is shown as one "also next month" row. */
function rows(events: WireProfile["events"]): MoneyRow[] {
  const sorted = [...events].sort((a, b) => a.on.localeCompare(b.on));
  const used = new Set<string>();
  return sorted.flatMap((e) => {
    if (used.has(e.id)) return [];
    const repeat = sorted.find((x) => x.id !== e.id && !used.has(x.id) && x.kind === e.kind && x.amount === e.amount && x.on === nextMonth(e.on));
    if (repeat) used.add(repeat.id);
    return [{ key: e.id, kind: e.kind, amount: toRupeeInput(e.amount), on: e.on, monthly: !!repeat }];
  });
}

export function fromProfile(p: WireProfile): Form {
  const text = (v: string | null | undefined) => (v === null || v === undefined || v === "0" ? "" : toRupeeInput(v));
  return {
    cash: toRupeeInput(p.openingCash),
    reserve: toRupeeInput(p.reserve),
    money: rows(p.events),
    cards: p.cards.map((c) => ({
      id: c.id,
      name: c.name ?? "",
      owed: toRupeeInput(c.current),
      limit: text(c.limit),
      bill: c.statementDue === null ? "" : toRupeeInput(c.statementDue),
      minimum: c.minimumDue === null ? "" : toRupeeInput(c.minimumDue),
      dueOn: c.dueOn ?? "",
      overdue: text(c.overdue),
    })),
    mode: "suggest",
    own: "",
  };
}

/** The same day next month, or its last day when the month is shorter. */
function nextMonth(date: string): string {
  const first = addDays(monthEnd(date), 1);
  const same = addDays(first, Number(date.slice(8)) - 1);
  return same <= monthEnd(first) ? same : monthEnd(first);
}

const paise = (text: string) => parseRupees(text || "0")?.toString() ?? null;

/** What is missing or wrong on one step, in words a person can act on. */
export function problems(form: Form, step: number, asOf: string): string[] {
  const out: string[] = [];
  const amount = (value: string, what: string, required = true) => {
    if (!value.trim()) {
      if (required) out.push(`Enter ${what}.`);
    } else if (parseRupees(value) === null) out.push(`${what}: use numbers only, for example 15000.`);
  };
  if (step === 0) {
    amount(form.cash, "the money in your bank");
    amount(form.reserve, "the safety money", false);
  }
  if (step === 1)
    form.money.filter((r) => r.amount.trim() || r.on).forEach((r, i) => {
      amount(r.amount, `the amount in row ${i + 1}`);
      if (!r.on) out.push(`Pick the date in row ${i + 1}.`);
      else if (r.on < asOf) out.push(`Row ${i + 1}: pick today or a later date.`);
    });
  if (step === 2)
    form.cards.forEach((c, i) => {
      const who = c.name.trim() || `card ${i + 1}`;
      amount(c.owed, `what you owe on ${who}`);
      amount(c.minimum, `the minimum due on ${who}`);
      amount(c.limit, `the limit of ${who}`, false);
      amount(c.bill, `the bill amount of ${who}`, false);
      amount(c.overdue, `the late amount of ${who}`, false);
      if (!c.dueOn) out.push(`Pick the due date of ${who}.`);
    });
  if (step === 3 && form.mode === "own") {
    amount(form.own, "the amount you want to pay");
    const owed = form.cards.reduce((a, c) => a + (parseRupees(c.owed || "0") ?? 0n), 0n);
    if ((parseRupees(form.own || "0") ?? 0n) > owed) out.push(`That is more than you owe on your cards (${formatINR(owed)}).`);
  }
  return out;
}

/** `keep` carries over what the questions do not ask about, when the same person edits their details. */
export function toProfile(form: Form, base: WireProfile, keep = false): WireProfile {
  const events = form.money
    .filter((r) => r.amount.trim() && r.on)
    .flatMap((r, i) => {
      const event = { id: `e${i + 1}`, kind: r.kind, on: r.on, amount: paise(r.amount)! };
      return r.monthly ? [event, { ...event, id: `e${i + 1}-next`, on: nextMonth(r.on) }] : [event];
    });
  const earlier = (id: string) => (keep ? base.cards.find((c) => c.id === id) : undefined);
  const cards = form.cards.map((c) => ({
    id: c.id,
    name: c.name.trim() || undefined,
    limitGroup: earlier(c.id)?.limitGroup ?? c.id.toLowerCase(),
    limit: c.limit.trim() ? paise(c.limit) : null,
    current: paise(c.owed)!,
    statementDue: paise(c.bill.trim() || c.owed)!,
    minimumDue: paise(c.minimum)!,
    overdue: paise(c.overdue)!,
    dueOn: c.dueOn,
    lastReportedOn: earlier(c.id)?.lastReportedOn ?? null,
    reportedBalance: earlier(c.id)?.reportedBalance ?? null,
    balanceIncludesShared: earlier(c.id)?.balanceIncludesShared ?? false,
  }));
  const profile: WireProfile = {
    ...base,
    displayName: "My plan",
    reviewOn: keep ? (base.reviewOn ?? null) : null,
    openingCash: paise(form.cash)!,
    reserve: paise(form.reserve)!,
    events,
    cards,
    target: keep && base.target && base.target.postedBy >= base.asOf ? base.target : null,
    draft: { initiateOn: base.asOf, total: "0", byCard: Object.fromEntries(cards.map((c) => [c.id, "0"])) },
    stress: { salaryEventId: events.find((e) => e.kind === "salary")?.id ?? null, delayDays: 0, emergency: { on: addDays(base.asOf, 3), amount: "0" } },
    score: keep ? base.score : null,
  };
  if (form.mode === "own") {
    const parsed = parseProfile(profile);
    const owed = parsed.cards.reduce((a, c) => a + c.current, 0n);
    const wanted = BigInt(paise(form.own)!);
    const byCard = splitAmount(parsed, wanted < owed ? wanted : owed);
    profile.draft = {
      initiateOn: base.asOf,
      total: Object.values(byCard).reduce((a, v) => a + v, 0n).toString(),
      byCard: Object.fromEntries(Object.entries(byCard).map(([k, v]) => [k, v.toString()])),
    };
  }
  return profile;
}
