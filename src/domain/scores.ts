// Manual score entries. A score comes only from a dated report the user typed in; nothing here predicts one.
import { z } from "zod";
import { DEMO_AS_OF } from "./demo";
import { isoDate } from "./schema";

export const BUREAU = "TransUnion CIBIL";
export const SCORE_MIN = 300;
export const SCORE_MAX = 900;
export type DataSet = "demo" | "personal";
export const dataSetSchema = z.enum(["demo", "personal"]);

export interface ScoreEntry {
  id: string;
  dataSet: DataSet;
  bureau: string;
  reportDate: string;
  score: number;
}

export const todayInIndia = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);

/** The fictional demo is dated, so its own "today" is allowed even when the real clock is earlier. */
export function latestReportDate(dataSet: DataSet, today = todayInIndia()) {
  return dataSet === "demo" && DEMO_AS_OF > today ? DEMO_AS_OF : today;
}

export const scoreSchema = z
  .object({
    dataSet: dataSetSchema,
    bureau: z.literal(BUREAU, "Choose the score source"),
    reportDate: isoDate,
    score: z
      .number("Enter the score shown on the report")
      .int("Enter a whole number")
      .min(SCORE_MIN, `Scores start at ${SCORE_MIN}`)
      .max(SCORE_MAX, `Scores go up to ${SCORE_MAX}`),
    /** Set only after the user chose to overwrite the entry already dated that day. */
    replace: z.boolean().default(false),
  })
  .superRefine((e, ctx) => {
    if (e.reportDate > latestReportDate(e.dataSet))
      ctx.addIssue({ code: "custom", path: ["reportDate"], message: "A report date cannot be in the future" });
  });

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const byReportDate = <T extends { reportDate: string }>(entries: T[]) =>
  [...entries].sort((a, b) => a.reportDate.localeCompare(b.reportDate));

/** The latest entry and how it differs from the one before, from the same bureau. */
export function scoreSummary(entries: ScoreEntry[]) {
  const ordered = byReportDate(entries.filter((e) => e.bureau === BUREAU));
  const latest = ordered.at(-1) ?? null;
  const previous = ordered.at(-2) ?? null;
  if (!latest) return { ordered, latest, previous, delta: null, change: null };
  if (!previous) return { ordered, latest, previous, delta: null, change: "First entry. Add a later report to compare." };
  const delta = latest.score - previous.score;
  const month = MONTHS[Number(previous.reportDate.slice(5, 7)) - 1];
  const year = previous.reportDate.slice(0, 4) === latest.reportDate.slice(0, 4) ? "" : ` ${previous.reportDate.slice(0, 4)}`;
  const points = `${Math.abs(delta)} ${Math.abs(delta) === 1 ? "point" : "points"}`;
  const change = delta === 0 ? `Unchanged since ${month}${year}` : `${delta > 0 ? "Up" : "Down"} ${points} since ${month}${year}`;
  return { ordered, latest, previous, delta, change };
}
