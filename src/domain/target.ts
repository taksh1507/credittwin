// Reverse planning: from a chosen utilisation and date back to the payment, the gap and the first date.
import { addDays, formatDate } from "./date";
import { buildLedger, capacityFrom, cardName, postDate } from "./ledger";
import { clamp, formatINR, formatPercent, min, positive, sum } from "./money";
import { capacities, evaluatePath, minimumsUnknown, requiredPath, scheduleFor, type Path } from "./paths";
import type { CashEvent, Draft, LedgerRow, Payment, Profile } from "./types";
import { usageFor } from "./usage";

export interface TargetPlan {
  status: "met_already" | "met_at_risk" | "feasible" | "at_risk" | "not_by_date" | "infeasible" | "missed_cutoff" | "blocked" | "no_target";
  usageBps: number;
  postedBy: string;
  totalBalance: bigint;
  totalLimit: bigint;
  allowedBalance: bigint;
  required: bigint;
  maxByDate: bigint;
  gap: bigint;
  overCycleBy: bigint;
  earliestPosting: string | null;
  /** The ledger row that limits how much can be paid by the chosen date. */
  limitingRow: LedgerRow | null;
  cashAfterHorizon: bigint | null;
  horizonEnd: string | null;
  additionalDues: bigint;
  bestBpsByDate: number | null;
  schedule: Payment[];
  messages: string[];
}

export function planTarget(profile: Profile, events: CashEvent[]): TargetPlan {
  const target = profile.target;
  const empty = {
    usageBps: target?.usageBps ?? 0,
    postedBy: target?.postedBy ?? profile.asOf,
    totalBalance: 0n,
    totalLimit: 0n,
    allowedBalance: 0n,
    required: 0n,
    maxByDate: 0n,
    gap: 0n,
    overCycleBy: 0n,
    earliestPosting: null,
    limitingRow: null,
    cashAfterHorizon: null,
    horizonEnd: null,
    additionalDues: 0n,
    bestBpsByDate: null,
    schedule: [] as Payment[],
  };
  if (!target) return { ...empty, status: "no_target", messages: ["Choose a utilisation target and a date."] };

  const usage = usageFor(profile.cards, {});
  if (usage.status === "blocked") return { ...empty, status: "blocked", messages: usage.messages };
  if (minimumsUnknown(profile))
    return { ...empty, status: "blocked", messages: ["Add every card's minimum due and due date. A goal cannot be called achievable while a required payment is unknown."] };

  const totalBalance = usage.balance!;
  const totalLimit = usage.limit!;
  const allowedBalance = (totalLimit * BigInt(target.usageBps)) / 10000n;
  const required = positive(totalBalance - allowedBalance);
  const caps = capacities(profile, events);
  const base = buildLedger(profile, events, []);

  const latestStart = addDays(target.postedBy, -profile.postingLagDays);
  const missed = latestStart < profile.asOf;
  const byDate = missed ? null : capacityFrom(base, profile.reserve, latestStart);
  const overCycleBy = positive(required - caps.cycle);

  // Every verdict comes from replaying the whole schedule, so it cannot disagree with the ledger.
  const none: Draft = { initiateOn: profile.asOf, total: 0n, byCard: {} };
  const replay = (on: string) =>
    evaluatePath(profile, events, none, scheduleFor(profile, [], on, required, "Needed for your chosen target"));
  const safe = (path: Path) => path.cash.reserveGap === 0n && path.minimums.every((m) => m.status !== "late" && m.status !== "unfunded");
  // Capacity only changes on event dates, so those, today and the deadline are the dates worth testing.
  const dates = [...new Set([profile.asOf, ...events.map((e) => e.on), ...(missed ? [] : [latestStart])])]
    .filter((d) => d >= profile.asOf)
    .sort();
  const firstStart = required === 0n ? profile.asOf : overCycleBy > 0n ? undefined : dates.find((d) => safe(replay(d)));
  const atDeadline = missed || required === 0n ? null : replay(latestStart);
  const minimumsOnly = requiredPath(profile, events, none);
  const unsafeAnyway = !safe(minimumsOnly);
  const overdue = profile.cards.find((c) => c.overdue > 0n);

  let status: TargetPlan["status"];
  // Reaching a usage figure says nothing about whether the dues and the reserve are safe.
  if (required === 0n) status = unsafeAnyway || overdue ? "met_at_risk" : "met_already";
  else if (overCycleBy > 0n) status = "infeasible";
  else if (missed) status = "missed_cutoff";
  else if (firstStart && firstStart <= latestStart) status = "feasible";
  else if (!firstStart && unsafeAnyway) status = "at_risk";
  else status = "not_by_date";

  const capacity = byDate ? clamp(byDate.amount, 0n, caps.payable) : 0n;
  const shortfall = status === "at_risk" ? min(atDeadline!.cash.reserveGap, required) : positive(required - capacity);
  const maxByDate = status === "at_risk" ? required - shortfall : capacity;
  const earliestPosting = firstStart && status !== "infeasible" ? postDate(profile, firstStart) : null;

  const offered = status === "feasible" || status === "not_by_date";
  const schedule = offered && firstStart ? scheduleFor(profile, [], firstStart, required, "Needed for your chosen target") : [];
  const additionalDues = positive(sum(schedule.map((p) => p.amount)) - required);
  const shown = evaluatePath(profile, events, none, schedule.length ? schedule : (atDeadline ?? minimumsOnly).payments);
  const horizon = shown.rows.filter((r) => r.type === "debit").at(-1) ?? shown.rows.at(-1)!;

  const best = totalBalance - maxByDate;
  const bestBps = totalLimit > 0n ? Number((best * 10000n + totalLimit - 1n) / totalLimit) : null;

  const messages = [
    `Your chosen target of ${formatPercent(BigInt(target.usageBps), 10000n)} allows ${formatINR(allowedBalance)} outstanding on ${formatINR(totalLimit)} of limits.`,
    `${formatINR(totalBalance)} − ${formatINR(allowedBalance)} = ${formatINR(required)} to pay.`,
  ];
  if (missed) messages.push(`With ${profile.postingLagDays}-day posting, the cutoff for ${formatDate(target.postedBy)} has already passed.`);
  if (status === "not_by_date" && byDate)
    messages.push(`Only ${formatINR(capacity)} fits by ${formatDate(target.postedBy)}. The limit is ${byDate.bindingRow.label} on ${formatDate(byDate.bindingRow.date)}.`);
  if (status === "at_risk") {
    const breach = atDeadline!.cash.firstBreach;
    messages.push(
      breach
        ? `This goal cannot be reached with your reserve intact: cash falls below ${formatINR(profile.reserve)} at ${breach.label} on ${formatDate(breach.date)}. Resolve that first.`
        : "A required minimum would be late or unfunded. Resolve that first.",
    );
  }
  if (status === "met_at_risk") {
    const breach = minimumsOnly.cash.firstBreach;
    messages.push(
      overdue
        ? `The usage target is met, but this is not safe: ${cardName(overdue)} has ${formatINR(overdue.overdue)} overdue. Pay that first.`
        : breach
          ? `The usage target is met, but this is not safe: cash falls below ${formatINR(profile.reserve)} at ${breach.label} on ${formatDate(breach.date)}.`
          : "The usage target is met, but this is not safe: a required minimum would be late or unfunded.",
    );
  }
  if (status === "infeasible")
    messages.push(`This is ${formatINR(overCycleBy)} more than the supplied cycle can fund with the reserve intact.`);
  if (!["infeasible", "met_already", "met_at_risk", "at_risk"].includes(status)) {
    if (earliestPosting) messages.push(`Earliest modelled posting date: ${formatDate(earliestPosting)}.`);
    else messages.push("No date in the supplied events can fund this. Add later income to extend the forecast.");
  }
  if (additionalDues > 0n) messages.push(`Required minimums add ${formatINR(additionalDues)} beyond the goal payment.`);
  messages.push("A posted balance is not the same as a bureau-visible balance. Reporting takes longer.");

  return {
    status,
    usageBps: target.usageBps,
    postedBy: target.postedBy,
    totalBalance,
    totalLimit,
    allowedBalance,
    required,
    maxByDate,
    gap: shortfall,
    overCycleBy,
    earliestPosting,
    limitingRow: status === "met_at_risk" ? minimumsOnly.cash.firstBreach : status === "at_risk" ? atDeadline!.cash.firstBreach : (byDate?.bindingRow ?? null),
    cashAfterHorizon: horizon.balance,
    horizonEnd: horizon.date,
    additionalDues,
    bestBpsByDate: ["feasible", "met_already", "met_at_risk"].includes(status) ? null : bestBps,
    schedule,
    messages,
  };
}
