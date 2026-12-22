// Validation at the system boundary. Wire money is a decimal string of paise; the engine gets BigInt.
import { z } from "zod";
import { addDays, isIsoDate } from "./date";
import { MAX_PAISE, sum } from "./money";
import type { Profile } from "./types";

export const paise = z
  .string()
  .regex(/^\d{1,19}$/, "Enter a non-negative amount")
  .refine((v) => /^\d{1,19}$/.test(v) && BigInt(v) <= MAX_PAISE, "Amount is too large")
  .transform((v) => BigInt(v));

export const isoDate = z
  .string()
  .refine(isIsoDate, "Enter a valid date")
  .refine((v) => v >= "2000-01-01" && v <= "2100-12-31", "Enter a date between 2000 and 2100");

/** How far ahead a forecast may reach. Reporting dates are listed one by one, so this bounds the work. */
export const MAX_FORECAST_DAYS = 731;
const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, "Use letters, numbers, - or _");
const text = z.string().trim().min(1).max(60);

const cashEvent = z.object({
  id,
  kind: z.enum(["essential", "emi", "salary", "other_income", "other_expense"]),
  label: text.optional(),
  on: isoDate,
  amount: paise,
});

const card = z.object({
  id,
  name: text.optional(),
  limitGroup: id,
  limit: paise.nullable(),
  current: paise,
  statementDue: paise.nullable(),
  minimumDue: paise.nullable(),
  overdue: paise.default(0n),
  dueOn: isoDate.nullable(),
  lastReportedOn: isoDate.nullable(),
  reportedBalance: paise.nullable(),
  balanceIncludesShared: z.boolean().default(false),
});

export const profileSchema = z
  .object({
    displayName: text,
    asOf: isoDate,
    reviewOn: isoDate.nullable(),
    currency: z.literal("INR").default("INR"),
    timeZone: z.literal("Asia/Kolkata").default("Asia/Kolkata"),
    openingCash: paise,
    reserve: paise,
    postingLagDays: z.number().int().min(0).max(14),
    balanceBasis: z.enum(["posted_by_reference_date", "unknown"]),
    events: z.array(cashEvent).max(60),
    cards: z.array(card).min(1, "Add at least one card").max(4),
    target: z.object({ usageBps: z.number().int().min(0).max(10000), postedBy: isoDate }).nullable(),
    draft: z.object({ initiateOn: isoDate, total: paise, byCard: z.record(id, paise) }),
    stress: z.object({
      salaryEventId: id.nullable(),
      delayDays: z.number().int().min(0).max(60),
      emergency: z.object({ on: isoDate, amount: paise }),
    }),
    score: z
      .object({ value: z.number().int().min(300).max(900), bureau: text, observedOn: isoDate })
      .nullable()
      .default(null),
  })
  .superRefine((p, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path, message });
    const duplicate = (ids: string[]) => ids.find((v, i) => ids.indexOf(v) !== i);

    const eventDup = duplicate(p.events.map((e) => e.id));
    if (eventDup) issue(["events"], `Duplicate event ID "${eventDup}"`);
    const cardDup = duplicate(p.cards.map((c) => c.id));
    if (cardDup) issue(["cards"], `Duplicate card ID "${cardDup}"`);

    p.events.forEach((e, i) => {
      if (e.on < p.asOf) issue(["events", i, "on"], "Events before the current date are already in opening cash");
    });

    const latest = isIsoDate(p.asOf) ? addDays(p.asOf, MAX_FORECAST_DAYS) : "";
    const tooFar = (path: (string | number)[], date: string | null | undefined) => {
      if (latest && date && date > latest) issue(path, "Choose a date within two years of the current date");
    };
    p.events.forEach((e, i) => tooFar(["events", i, "on"], e.on));
    p.cards.forEach((c, i) => tooFar(["cards", i, "dueOn"], c.dueOn));
    tooFar(["reviewOn"], p.reviewOn);
    tooFar(["draft", "initiateOn"], p.draft.initiateOn);
    tooFar(["target", "postedBy"], p.target?.postedBy);
    tooFar(["stress", "emergency", "on"], p.stress.emergency.on);

    p.cards.forEach((c, i) => {
      if (c.statementDue !== null && c.statementDue > c.current)
        issue(["cards", i, "statementDue"], "Remaining statement cannot exceed the current balance");
      if (c.minimumDue !== null && c.statementDue !== null && c.minimumDue > c.statementDue)
        issue(["cards", i, "minimumDue"], "Minimum due cannot exceed the remaining statement");
      if (c.overdue > (c.minimumDue ?? c.current))
        issue(["cards", i, "overdue"], "Overdue amount must be included in the minimum due");
      if (c.limit !== null && c.limit === 0n) issue(["cards", i, "limit"], "A limit of zero is not valid");
    });

    const limits = new Map<string, bigint | null>();
    p.cards.forEach((c, i) => {
      if (limits.has(c.limitGroup) && limits.get(c.limitGroup) !== c.limit)
        issue(["cards", i, "limit"], "Cards sharing a limit must show the same limit");
      limits.set(c.limitGroup, c.limit);
    });

    if (p.draft.initiateOn < p.asOf) issue(["draft", "initiateOn"], "A new payment cannot be backdated");
    for (const [cardId, amount] of Object.entries(p.draft.byCard)) {
      const match = p.cards.find((c) => c.id === cardId);
      if (!match) issue(["draft", "byCard", cardId], "Payment refers to an unknown card");
      else if (amount > match.current) issue(["draft", "byCard", cardId], "Payment is more than the card balance");
    }
    if (sum(Object.values(p.draft.byCard)) !== p.draft.total)
      issue(["draft", "total"], "Card amounts must add up to the total payment");

    if (p.stress.salaryEventId && !p.events.some((e) => e.id === p.stress.salaryEventId))
      issue(["stress", "salaryEventId"], "The delayed income event does not exist");
    if (p.stress.emergency.amount > 0n && p.stress.emergency.on < p.asOf)
      issue(["stress", "emergency", "on"], "An emergency cannot be before the current date");
    if (p.target && p.target.postedBy < p.asOf)
      issue(["target", "postedBy"], "Choose a target date on or after the current date");
  });

export type WireProfile = z.input<typeof profileSchema>;

export function parseProfile(input: unknown): Profile {
  return profileSchema.parse(input) as Profile;
}

/** Turn a zod error into field-specific messages keyed by dotted path. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) out[issue.path.join(".") || "request"] ??= issue.message;
  return out;
}

/** Converts every BigInt to a decimal string so results can travel as JSON. */
export function toWire<T>(value: T): Wire<T> {
  return JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
}

export type Wire<T> = T extends bigint
  ? string
  : T extends (infer U)[]
    ? Wire<U>[]
    : T extends object
      ? { [K in keyof T]: Wire<T[K]> }
      : T;
