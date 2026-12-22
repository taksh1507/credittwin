// Reporting calendar estimate and the like-for-like "pay now or wait" comparison.
import { minimumsUnknown, type Path } from "./paths";
import { addDays, diffDays, formatDate, monthEnd } from "./date";
import { cardStateAt } from "./ledger";
import { formatINR, formatPercent, sum } from "./money";
import type { Profile } from "./types";
import { usageFor, type Usage } from "./usage";

/** Versioned modelling rules, based on the RBI reporting calendar effective 1 July 2026. */
export const REPORTING_RULES = {
  version: "rbi-cic-2026-07",
  referenceDays: [9, 16, 23],
  interimSubmissionDays: 4,
  fullFileDayOfNextMonth: 5,
  processingDays: 3,
} as const;

export interface Reference {
  on: string;
  submitBy: string;
  processedBy: string;
  fullFile: boolean;
}

export function referenceFor(on: string): Reference {
  const fullFile = on === monthEnd(on);
  const submitBy = fullFile
    ? `${addDays(monthEnd(on), 1).slice(0, 8)}0${REPORTING_RULES.fullFileDayOfNextMonth}`
    : addDays(on, REPORTING_RULES.interimSubmissionDays);
  return { on, fullFile, submitBy, processedBy: addDays(submitBy, REPORTING_RULES.processingDays) };
}

/** All reference dates from `from` to `to`, inclusive. */
export function referencesBetween(from: string, to: string): Reference[] {
  const out: Reference[] = [];
  for (let month = `${from.slice(0, 8)}01`; month <= to; month = addDays(monthEnd(month), 1)) {
    const days = [...REPORTING_RULES.referenceDays.map((d) => `${month.slice(0, 8)}${String(d).padStart(2, "0")}`), monthEnd(month)];
    out.push(...days.filter((d) => d >= from && d <= to).map(referenceFor));
  }
  return out;
}

export interface Timing {
  rulesVersion: string;
  references: (Reference & { earlyBalances: Record<string, bigint>; waitBalances: Record<string, bigint>; early: Usage; wait: Usage })[];
  reviewOn: string | null;
  relevant: string | null;
  priorUsage: Usage;
  recommendation: "wait" | "pay_early" | "no_difference" | "either";
  headline: string;
  reasons: string[];
  cashRetained: { amount: bigint; days: number; until: string };
  /** The advised schedule still leaves a problem, so it must not be presented as safe. */
  unresolved: boolean;
}

/** Every minimum is funded and posts by its due date. An already overdue balance is reported separately. */
const dueCovered = (path: Path) =>
  path.minimums.every(
    (m) =>
      m.status !== "unfunded" &&
      (!m.required || sum(path.payments.filter((p) => p.cardId === m.cardId && p.postOn <= m.dueOn!).map((p) => p.amount)) >= m.required),
  );

export function compareTiming(profile: Profile, early: Path, wait: Path, settleOn: string): Timing {
  const at = (path: Path, date: string) =>
    Object.fromEntries(profile.cards.map((c) => [c.id, cardStateAt(c, path.payments, date).current]));
  const horizon = addDays(profile.reviewOn && profile.reviewOn > settleOn ? profile.reviewOn : settleOn, 40);
  const references = referencesBetween(addDays(profile.asOf, -7), horizon).map((r) => {
    const earlyBalances = at(early, r.on);
    const waitBalances = at(wait, r.on);
    return { ...r, earlyBalances, waitBalances, early: usageFor(profile.cards, earlyBalances), wait: usageFor(profile.cards, waitBalances) };
  });

  const review = profile.reviewOn;
  const relevant = review ? (references.filter((r) => r.processedBy < review).at(-1) ?? null) : null;
  const draftTotal = profile.draft.total;
  const days = Math.max(0, diffDays(profile.draft.initiateOn, settleOn));
  const retained = { amount: draftTotal, days, until: settleOn };
  const priorUsage = usageFor(profile.cards, {});
  const reasons: string[] = [];
  let recommendation: Timing["recommendation"];
  let headline: string;

  const percent = (u: Usage) => (u.status === "ok" ? formatPercent(u.balance!, u.limit!) : "unknown");
  const keep = draftTotal > 0n && days > 0 ? `Waiting keeps ${formatINR(draftTotal)} in your account for ${days} more days.` : "";

  const overdue = sum(profile.cards.map((c) => c.overdue));
  if (overdue > 0n) reasons.push(`${formatINR(overdue)} is already overdue. Pay it now, whichever option you choose.`);

  const overdraws = early.cash.deficit > 0n;
  if (minimumsUnknown(profile)) {
    recommendation = "either";
    headline = "Add every minimum due and due date before choosing";
    reasons.push("A required payment is unknown, so neither schedule can be called safe.");
  } else if (overdraws) {
    recommendation = wait.cash.deficit === 0n && dueCovered(wait) ? "wait" : "either";
    headline = recommendation === "wait" ? "Do not pay now: it would take your account below ₹0" : "Both schedules take your account below ₹0 or miss a minimum";
    reasons.push(`Paying now leaves a shortfall of ${formatINR(early.cash.deficit)} on ${formatDate(early.cash.lowestOn)}.`);
  } else if (!dueCovered(early) && !dueCovered(wait)) {
    recommendation = "either";
    headline = "Neither schedule covers every minimum on time";
    reasons.push("Contact the card issuer about options before the due date.");
  } else if (early.cash.reserveGap > wait.cash.reserveGap) {
    recommendation = "wait";
    headline = "Waiting protects more of your reserve";
    reasons.push(`Paying now ends up ${formatINR(early.cash.reserveGap)} below your reserve.`);
  } else if (!dueCovered(wait) && dueCovered(early) && early.cash.reserveGap > 0n) {
    recommendation = "either";
    headline = "Each choice has a problem";
    reasons.push(`Waiting misses a required payment, and paying early leaves you ${formatINR(early.cash.reserveGap)} below your reserve. Contact the card issuer.`);
  } else if (!dueCovered(wait) && dueCovered(early)) {
    recommendation = "pay_early";
    headline = "Pay early: waiting misses a required payment";
    reasons.push("On the waiting schedule at least one minimum is late or unfunded.");
  } else if (early.cash.reserveGap > 0n) {
    // Both schedules fall short by the same amount. An earlier reported balance does not justify that.
    recommendation = "wait";
    headline = "Do not pay early: your reserve is not protected";
    reasons.push(`Both schedules end up ${formatINR(early.cash.reserveGap)} below your reserve. Waiting keeps the money available while you resolve it.`);
  } else if (!review) {
    recommendation = "wait";
    headline = "Waiting is a reasonable choice";
    reasons.push("No review date is set, so an earlier reported balance has no demonstrated benefit.", keep || "There is no early amount to hold back.");
    reasons.push("Required minimums are still paid on time.");
  } else if (!relevant || relevant.on < early.snapshot.on) {
    recommendation = "no_difference";
    headline = `Too close to ${formatDate(review)} to rely on a change`;
    reasons.push(
      relevant
        ? `The latest reference date expected to be processed before the review is ${formatDate(relevant.on)}, before your payment posts on ${formatDate(early.snapshot.on)}.`
        : "No reference date is expected to be processed before the review.",
      keep,
    );
  } else if (relevant.early.status !== "ok") {
    recommendation = "either";
    headline = "Utilisation cannot be compared yet";
    reasons.push(...relevant.early.messages);
  } else if (relevant.early.balance === relevant.wait.balance) {
    recommendation = "wait";
    headline = `Wait: both show ${percent(relevant.wait)} for ${formatDate(relevant.on)}`;
    reasons.push("Both schedules could show the same balance before the review.", keep || "There is no early amount to hold back.");
  } else if (relevant.early.balance! < relevant.wait.balance!) {
    recommendation = "pay_early";
    headline = `Paying early could show ${percent(relevant.early)} instead of ${percent(relevant.wait)}`;
    reasons.push(
      `For the ${formatDate(relevant.on)} reference date, estimated processed by ${formatDate(relevant.processedBy)}.`,
      `The cost is liquidity: ${formatINR(draftTotal)} leaves your account ${days} days sooner.`,
    );
  } else {
    recommendation = "wait";
    headline = "Waiting is at least as good";
    reasons.push(keep);
  }
  const advised = recommendation === "pay_early" ? early : wait;
  const unresolved = advised.cash.reserveGap > 0n || !dueCovered(advised) || overdue > 0n;
  if (recommendation === "wait" && wait.cash.reserveGap > 0n && !reasons.some((r) => r.startsWith("Both schedules")))
    reasons.push(`Waiting does not make this safe: cash still falls ${formatINR(wait.cash.reserveGap)} below your reserve.`);
  if (profile.balanceBasis === "unknown")
    reasons.push(`Your issuer's balance basis is unknown, so the earlier balance (${percent(priorUsage)}) may still be what is shown.`);
  reasons.push("Estimate only. Acceptance, rejection, posting cutoffs and lender display times can differ.");
  if ((early.final.unpaidBilled ?? 0n) > 0n)
    reasons.push("If any billed amount stays unpaid, interest may apply and paying sooner can reduce it. Charges are not modelled here.");

  return {
    rulesVersion: REPORTING_RULES.version,
    references,
    reviewOn: review,
    relevant: relevant?.on ?? null,
    priorUsage,
    recommendation,
    headline,
    reasons: reasons.filter(Boolean),
    cashRetained: retained,
    unresolved,
  };
}
