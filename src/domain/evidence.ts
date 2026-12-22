// Compare later, dated evidence with the saved prediction. The prediction is never rewritten.
import { z } from "zod";
import { formatDate } from "./date";
import { cardName, cardStateAt } from "./ledger";
import { formatINR, positive, sum } from "./money";
import { isoDate, paise } from "./schema";
import { referenceFor, referencesBetween } from "./timing";
import type { Payment, Profile } from "./types";
import { usageFor } from "./usage";

const source = z.string().trim().min(1).max(60);
const ref = z.string().trim().min(1).max(80);
const positivePaise = paise.refine((v) => v > 0n, "Enter an amount above zero");

export const observationSchema = z
  .discriminatedUnion("type", [
    z.object({ type: z.literal("initiation"), actionId: ref, amount: positivePaise, on: isoDate }),
    z.object({ type: z.literal("posting"), actionId: ref, amount: positivePaise, on: isoDate }),
    z.object({ type: z.literal("balance"), cardId: ref, balance: paise, reportedOn: isoDate, viewedOn: isoDate, source }),
    z.object({ type: z.literal("loan_status"), loan: source, status: z.enum(["closed", "active"]), reportedOn: isoDate, viewedOn: isoDate, source }),
    z.object({ type: z.literal("score"), value: z.number().int().min(300).max(900), bureau: source, observedOn: isoDate }),
    // Corrections are appended too: a reversal withdraws an earlier record without rewriting it.
    z.object({ type: z.literal("reversal"), targetId: ref }),
  ])
  .superRefine((o, ctx) => {
    if ("viewedOn" in o && o.viewedOn < o.reportedOn)
      ctx.addIssue({ code: "custom", path: ["viewedOn"], message: "You cannot view a record before its reporting date" });
  });

export type Observation = z.infer<typeof observationSchema>;
export type StoredObservation = { id: string; seq: number; createdAt: string; data: Observation };

export type EvidenceStatus =
  | "match"
  | "discrepancy"
  | "pending_posting"
  | "await_newer"
  | "stale_check"
  | "predates_plan"
  | "recorded"
  | "review_flag";

const reversedIds = (observations: StoredObservation[]) =>
  new Set(observations.flatMap((o) => (o.data.type === "reversal" ? [o.data.targetId] : [])));

/** The records that still count: everything except reversals and what they withdrew. */
export function effective(observations: StoredObservation[]) {
  const reversed = reversedIds(observations);
  return observations.filter((o) => o.data.type !== "reversal" && !reversed.has(o.id));
}

export interface Assessment {
  status: EvidenceStatus;
  predicted: bigint | null;
  difference: bigint | null;
  message: string;
}

export interface ActionProgress {
  actionId: string;
  cardId: string;
  planned: bigint;
  initiateOn: string;
  postOn: string;
  initiated: bigint;
  posted: bigint;
  remainingToInitiate: bigint;
  remainingToPost: bigint;
  status: "planned" | "initiated" | "partly_posted" | "posted" | "posted_late";
}

export function actionProgress(actions: Payment[], observations: StoredObservation[]): ActionProgress[] {
  const live = effective(observations);
  return actions.map((a) => {
    const of = (type: "initiation" | "posting") =>
      live.flatMap((o) => (o.data.type === type && o.data.actionId === a.id ? [o.data] : []));
    const initiated = sum(of("initiation").map((o) => o.amount));
    const postings = of("posting");
    const posted = sum(postings.map((o) => o.amount));
    const late = postings.some((o) => o.on > a.postOn);
    return {
      actionId: a.id,
      cardId: a.cardId,
      planned: a.amount,
      initiateOn: a.initiateOn,
      postOn: a.postOn,
      initiated,
      posted,
      remainingToInitiate: positive(a.amount - initiated),
      remainingToPost: positive(a.amount - posted),
      status: posted >= a.amount ? (late ? "posted_late" : "posted") : posted > 0n ? "partly_posted" : initiated > 0n ? "initiated" : "planned",
    };
  });
}

/** Returns why a new observation is not allowed, or null. */
export function observationProblem(profile: Profile, actions: Payment[], all: StoredObservation[], next: Observation): { field: string; message: string } | null {
  const existing = effective(all);
  if (next.type === "reversal") {
    const target = existing.find((o) => o.id === next.targetId);
    if (!target) return { field: "targetId", message: "That record does not exist or was already withdrawn" };
    const rest = existing.filter((o) => o.id !== next.targetId).map((o) => o.data);
    if (target.data.type === "initiation") {
      const id = target.data.actionId;
      const mine = rest.flatMap((d) => ((d.type === "initiation" || d.type === "posting") && d.actionId === id ? [d] : []));
      for (const { on } of mine.filter((d) => d.type === "posting")) {
        const upTo = (type: "initiation" | "posting") => sum(mine.filter((d) => d.type === type && d.on <= on).map((d) => d.amount));
        if (upTo("posting") > upTo("initiation"))
          return { field: "targetId", message: "Withdraw the posting record first: it depends on this payment" };
      }
    }
    return null;
  }
  if (next.type === "initiation" || next.type === "posting") {
    const progress = actionProgress(actions, existing).find((a) => a.actionId === next.actionId);
    if (!progress) return { field: "actionId", message: "That payment is not part of this plan" };
    if (next.on < profile.asOf) return { field: "on", message: "The date is before the plan started" };
    if (next.type === "initiation" && next.amount > progress.remainingToInitiate)
      return { field: "amount", message: `Only ${formatINR(progress.remainingToInitiate)} is left to start for this payment` };
    if (next.type === "posting") {
      const unposted = progress.initiated - progress.posted;
      if (next.amount > unposted)
        return { field: "amount", message: unposted > 0n ? `Only ${formatINR(unposted)} has been started and not yet posted` : "Record the payment as started first" };
      // At every posting date, the money posted so far must already have been started.
      const of = (type: "initiation" | "posting") =>
        [...existing.map((o) => o.data), next].flatMap((d) => (d.type === type && d.actionId === next.actionId ? [d] : []));
      const postings = of("posting");
      for (const { on } of postings) {
        const startedBy = sum(of("initiation").filter((d) => d.on <= on).map((d) => d.amount));
        if (sum(postings.filter((d) => d.on <= on).map((d) => d.amount)) > startedBy)
          return { field: "on", message: `A payment cannot post before it was started: only ${formatINR(startedBy)} had been started by ${formatDate(on)}` };
      }
    }
  }
  if (next.type === "balance" && !profile.cards.some((c) => c.id === next.cardId))
    return { field: "cardId", message: "That card is not part of this plan" };
  return null;
}

export function assess(profile: Profile, actions: Payment[], all: StoredObservation[], item: StoredObservation): Assessment {
  const observations = effective(all);
  const o = item.data;
  const none = { predicted: null, difference: null };
  if (o.type === "reversal") return { ...none, status: "recorded", message: "An earlier record was withdrawn." };
  if (o.type === "initiation" || o.type === "posting") {
    const action = actions.find((a) => a.id === o.actionId)!;
    const planned = o.type === "initiation" ? action.initiateOn : action.postOn;
    const when = o.on > planned ? `after the planned ${formatDate(planned)}` : "on schedule";
    return { ...none, status: "recorded", message: `${formatINR(o.amount)} ${o.type === "initiation" ? "started" : "posted"} ${formatDate(o.on)}, ${when}.` };
  }
  if (o.type === "score") {
    const same = observations.filter((x) => x.seq <= item.seq && x.data.type === "score" && x.data.bureau === o.bureau);
    const previous = same.at(-2)?.data;
    const message = previous && previous.type === "score"
      ? `${o.bureau}: ${previous.value} on ${formatDate(previous.observedOn)}, ${o.value} on ${formatDate(o.observedOn)}. The cause of a change cannot be identified.`
      : `${o.bureau} score ${o.value} recorded. Only later ${o.bureau} scores can be compared with it.`;
    return { ...none, status: "recorded", message };
  }
  if (o.type === "loan_status") {
    const closure = observations.find((x) => x.data.type === "loan_status" && x.data.loan === o.loan && x.data.status === "closed" && x.data.reportedOn < o.reportedOn);
    if (o.status === "active" && closure && closure.data.type === "loan_status")
      return { ...none, status: "review_flag", message: `${o.loan} still shows as active on ${formatDate(o.reportedOn)}, after closure evidence dated ${formatDate(closure.data.reportedOn)}. Review it with the lender. Nothing is filed for you.` };
    return { ...none, status: "recorded", message: `${o.loan} shown as ${o.status} on ${formatDate(o.reportedOn)}.` };
  }

  const card = profile.cards.find((c) => c.id === o.cardId)!;
  const predicted = cardStateAt(card, actions, o.reportedOn).current;
  const difference = o.balance - predicted;
  const mine = actions.filter((a) => a.cardId === o.cardId).sort((a, b) => a.postOn.localeCompare(b.postOn));

  if (mine.length && o.reportedOn < mine[0].postOn) {
    const next = referencesBetween(mine[0].postOn, `${Number(mine[0].postOn.slice(0, 4)) + 1}-12-31`)[0];
    const window = referenceFor(next.on).processedBy;
    return o.viewedOn <= window
      ? { predicted: null, difference: null, status: "await_newer", message: `This record is dated ${formatDate(o.reportedOn)}, before your payment. Wait for newer data: the ${formatDate(next.on)} balance is expected by ${formatDate(window)}.` }
      : { predicted: null, difference: null, status: "stale_check", message: `Still showing the ${formatDate(o.reportedOn)} record on ${formatDate(o.viewedOn)}, after the expected ${formatDate(window)}. Check for an update. This alone does not show a reporting error.` };
  }
  if (o.reportedOn < profile.asOf && !mine.length)
    return { predicted: null, difference: null, status: "predates_plan", message: `Dated ${formatDate(o.reportedOn)}, before this plan. It is not compared.` };
  if (difference === 0n)
    return { predicted, difference, status: "match", message: `Matches the ${formatINR(predicted)} forecast for ${formatDate(o.reportedOn)}.` };

  const expected = sum(mine.filter((a) => a.postOn <= o.reportedOn).map((a) => a.amount));
  const confirmed = sum(observations.flatMap((x) => (x.data.type === "posting" && mine.some((a) => a.id === (x.data as { actionId: string }).actionId) && x.data.on <= o.reportedOn ? [x.data.amount] : [])));
  if (confirmed < expected)
    return { predicted, difference, status: "pending_posting", message: `Forecast was ${formatINR(predicted)}, but ${formatINR(expected - confirmed)} due to post by ${formatDate(o.reportedOn)} is not confirmed. Check that the payment posted.` };
  const gap = difference < 0n ? -difference : difference;
  return { predicted, difference, status: "discrepancy", message: `${formatINR(gap)} ${difference > 0n ? "above" : "below"} the forecast. Check dates, new purchases, fees and reversals before treating it as an error.` };
}

export function planProgress(profile: Profile, actions: Payment[], observations: StoredObservation[]) {
  const ordered = [...observations].sort((a, b) => a.seq - b.seq);
  const reversed = reversedIds(ordered);
  const live = effective(ordered);
  const timeline = ordered.map((o) => ({ ...o, reversed: reversed.has(o.id), assessment: assess(profile, actions, ordered, o) }));
  const progress = actionProgress(actions, ordered);
  const latestSeen = live
    .flatMap((o) => ("viewedOn" in o.data ? [o.data.viewedOn] : "on" in o.data ? [o.data.on] : []))
    .sort()
    .at(-1) ?? profile.asOf;

  const cards = profile.cards.map((c) => {
    const posted = live.flatMap((o) => {
      if (o.data.type !== "posting") return [];
      const id = o.data.actionId;
      return actions.find((a) => a.id === id)?.cardId === c.id ? [o.data] : [];
    });
    const byDue = sum(posted.filter((p) => !c.dueOn || p.on <= c.dueOn).map((p) => p.amount));
    const total = sum(posted.map((p) => p.amount));
    const latestBalance = timeline.filter((t) => !t.reversed && t.data.type === "balance" && t.data.cardId === c.id).at(-1) ?? null;
    const minimum: "met" | "pending" | "not_confirmed_by_due" | "unknown" =
      c.minimumDue === null || c.dueOn === null ? "unknown"
      : byDue >= c.minimumDue ? "met"
      : latestSeen > c.dueOn ? "not_confirmed_by_due" : "pending";
    return {
      cardId: c.id,
      name: cardName(c),
      dueOn: c.dueOn,
      minimumDue: c.minimumDue,
      minimum,
      minimumOutstanding: c.minimumDue === null ? null : positive(c.minimumDue - byDue),
      unpaidBilled: c.statementDue === null ? null : positive(c.statementDue - total),
      originalBalance: c.current,
      projectedBalance: cardStateAt(c, actions, null).current,
      observed: latestBalance && latestBalance.data.type === "balance"
        ? { balance: latestBalance.data.balance, reportedOn: latestBalance.data.reportedOn, status: latestBalance.assessment.status, message: latestBalance.assessment.message }
        : null,
    };
  });

  // Observed utilisation is only comparable when every card has a record for the same date.
  const dates = new Set(cards.map((c) => c.observed?.reportedOn ?? null));
  const sameDate = dates.size === 1 && !dates.has(null);
  const date = sameDate ? [...dates][0]! : null;
  const usage = {
    original: usageFor(profile.cards, {}),
    projected: usageFor(profile.cards, Object.fromEntries(cards.map((c) => [c.cardId, c.projectedBalance]))),
    observedOn: date,
    observed: date ? usageFor(profile.cards, Object.fromEntries(cards.map((c) => [c.cardId, c.observed!.balance]))) : null,
    projectedOnSameDate: date
      ? usageFor(profile.cards, Object.fromEntries(profile.cards.map((c) => [c.id, cardStateAt(c, actions, date).current])))
      : null,
  };
  return { actions: progress, cards, usage, timeline };
}
