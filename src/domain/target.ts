// Reverse planning: from a chosen utilisation and date back to the payment, the gap and the first date.
import { equalUsage } from "./allocation";
import { addDays, formatDate } from "./date";
import { buildLedger, capacityFrom, postDate } from "./ledger";
import { clamp, formatINR, formatPercent, positive, sum } from "./money";
import { capacities, mandatoryPayments, payment, slotsFor } from "./paths";
import type { CashEvent, LedgerRow, Payment, Profile } from "./types";
import { usageFor } from "./usage";

export interface TargetPlan {
  status: "met_already" | "feasible" | "not_by_date" | "infeasible" | "missed_cutoff" | "blocked" | "no_target";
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

  const totalBalance = usage.balance!;
  const totalLimit = usage.limit!;
  const allowedBalance = (totalLimit * BigInt(target.usageBps)) / 10000n;
  const required = positive(totalBalance - allowedBalance);
  const caps = capacities(profile, events);
  const base = buildLedger(profile, events, []);

  const latestStart = addDays(target.postedBy, -profile.postingLagDays);
  const missed = latestStart < profile.asOf;
  const byDate = missed ? null : capacityFrom(base, profile.reserve, latestStart);
  const maxByDate = byDate ? clamp(byDate.amount, 0n, caps.payable) : 0n;

  // Capacity only changes on event dates, so those (and today) are the only dates worth testing.
  const dates = [...new Set([profile.asOf, ...events.map((e) => e.on).filter((d) => d >= profile.asOf)])].sort();
  const firstStart =
    required === 0n
      ? profile.asOf
      : dates.find((d) => clamp(capacityFrom(base, profile.reserve, d).amount, 0n, caps.payable) >= required);
  const earliestPosting = firstStart ? postDate(profile, firstStart) : null;

  // Build the schedule on the earliest date that meets the goal, preferring the requested date.
  const startOn = required <= maxByDate ? latestStart : firstStart;
  const floors = Object.fromEntries(profile.cards.map((c) => [c.id, c.minimumDue ?? 0n]));
  const slots = slotsFor(profile, [], floors)!;
  const split = equalUsage(slots, required);
  const chosenStart = required <= maxByDate && firstStart ? firstStart : startOn;
  const schedule = chosenStart
    ? profile.cards
        .filter((c) => (split[c.id] ?? 0n) > 0n)
        .map((c) => payment(profile, "top_up", c.id, split[c.id], chosenStart, "Needed for your chosen target"))
    : [];
  const dues = mandatoryPayments(profile, schedule);
  const additionalDues = sum(dues.map((p) => p.amount));
  const replayStart = chosenStart ?? dates.at(-1)!;
  const rows = buildLedger(profile, events, [
    ...profile.cards
      .filter((c) => (split[c.id] ?? 0n) > 0n)
      .map((c) => payment(profile, "top_up", c.id, split[c.id], replayStart, "target")),
    ...dues,
  ]);
  const emiRows = rows.filter((r) => r.type === "debit");
  const horizon = emiRows.at(-1) ?? rows.at(-1)!;

  const overCycleBy = positive(required - caps.cycle);
  const best = totalBalance - maxByDate;
  const bestBps = totalLimit > 0n ? Number((best * 10000n + totalLimit - 1n) / totalLimit) : null;

  let status: TargetPlan["status"];
  if (required === 0n) status = "met_already";
  else if (overCycleBy > 0n) status = "infeasible";
  else if (missed) status = "missed_cutoff";
  else if (required <= maxByDate) status = "feasible";
  else status = "not_by_date";

  const messages = [
    `Your chosen target of ${formatPercent(BigInt(target.usageBps), 10000n)} allows ${formatINR(allowedBalance)} outstanding on ${formatINR(totalLimit)} of limits.`,
    `${formatINR(totalBalance)} − ${formatINR(allowedBalance)} = ${formatINR(required)} to pay.`,
  ];
  if (missed) messages.push(`With ${profile.postingLagDays}-day posting, the cutoff for ${formatDate(target.postedBy)} has already passed.`);
  if (status === "not_by_date" && byDate)
    messages.push(`Only ${formatINR(maxByDate)} fits by ${formatDate(target.postedBy)}. The limit is ${byDate.bindingRow.label} on ${formatDate(byDate.bindingRow.date)}.`);
  if (status === "infeasible")
    messages.push(`This is ${formatINR(overCycleBy)} more than the supplied cycle can fund with the reserve intact.`);
  if (status !== "infeasible" && status !== "met_already") {
    if (earliestPosting) messages.push(`Earliest modelled posting date: ${formatDate(earliestPosting)}.`);
    else messages.push("No date in the supplied events can fund this. Add later income to extend the forecast.");
  }
  if (additionalDues > 0n) messages.push(`A further ${formatINR(additionalDues)} of minimums is still required.`);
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
    gap: positive(required - maxByDate),
    overCycleBy,
    earliestPosting: status === "infeasible" ? null : earliestPosting,
    limitingRow: byDate?.bindingRow ?? null,
    cashAfterHorizon: horizon.balance,
    horizonEnd: horizon.date,
    additionalDues,
    bestBpsByDate: status === "feasible" || status === "met_already" ? null : bestBps,
    schedule,
    messages,
  };
}
