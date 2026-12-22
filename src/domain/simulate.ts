// Orchestrates one calculation. The server calls this; its output is the authoritative result.
import { clearSmallestBill, equalAmounts, equalUsage, type Split } from "./allocation";
import { formatDate } from "./date";
import { findings, horizonWarnings } from "./findings";
import { applyStress, cardName, cardStateAt } from "./ledger";
import { formatINR, sum } from "./money";
import { capacities, cyclePaths, requiredPath, slotsFor, type Path } from "./paths";
import { smallestRepair } from "./repair";
import { stressReport } from "./stress";
import { suggestPayment } from "./suggest";
import { planTarget } from "./target";
import { compareTiming, REPORTING_RULES } from "./timing";
import type { Draft, Profile } from "./types";
import { usageFor } from "./usage";

export const ENGINE_VERSION = "1.2.0";
export const CHALLENGE_DELAY_DAYS = 7;

export const ASSUMPTIONS = [
  "You have made no new payment yet and have no prior revolving balance.",
  "No new purchases, unknown transfers, fees or interest are added.",
  "A posted payment reduces the open statement first, and the minimum by the same amount.",
  "Cash leaves your account when a payment is started. The card is credited after the posting lag.",
  "On the same day, expenses are debited before income arrives. A payment on payday depends on the salary arriving before cutoff.",
  "Minimums are started on the last day that still posts by the due date.",
  "Score effects, lender decisions and bureau display dates cannot be predicted.",
];

export interface SplitOption {
  id: string;
  label: string;
  draft: Draft;
  path: Path;
}

function option(profile: Profile, events: ReturnType<typeof applyStress>, id: string, label: string, split: Split): SplitOption {
  const draft: Draft = { initiateOn: profile.draft.initiateOn, total: sum(Object.values(split)), byCard: split };
  return { id, label, draft, path: requiredPath(profile, events, draft) };
}

/** The opening decision: the same budget split two ways, replayed with the first income a week late. */
function challenge(profile: Profile) {
  const stress = { ...profile.stress, delayDays: CHALLENGE_DELAY_DAYS, emergency: { ...profile.stress.emergency, amount: 0n } };
  const events = applyStress(profile, stress);
  const slots = slotsFor(profile, [], {});
  const event = profile.events.find((e) => e.id === stress.salaryEventId);
  if (!slots || !event || profile.cards.length < 2 || profile.draft.total === 0n) return null;
  const ratioSorted = [...slots].sort((a, b) => Number(b.balance * a.limit - a.balance * b.limit) || a.cardId.localeCompare(b.cardId));
  let left = profile.draft.total;
  const concentrate: Split = Object.fromEntries(
    ratioSorted.map((s) => {
      const pay = left < s.balance ? left : s.balance;
      left -= pay;
      return [s.cardId, pay];
    }),
  );
  const first = profile.cards.find((c) => c.id === ratioSorted[0].cardId)!;
  const options = [
    option(
      profile,
      events,
      "concentrate",
      Object.values(concentrate).filter((v) => v > 0n).length > 1 ? `${cardName(first)} first, then the rest` : `All to ${cardName(first)}`,
      concentrate,
    ),
    option(profile, events, "balance", "Split to even out usage", equalUsage(slots, profile.draft.total)),
    option(profile, events, "yours", "Your split", profile.draft.byCard),
  ];
  return {
    delayDays: CHALLENGE_DELAY_DAYS,
    incomeOn: event.on,
    delayedTo: events.find((e) => e.id === event.id)!.on,
    options,
  };
}

export function simulate(profile: Profile) {
  const events = applyStress(profile, profile.stress);
  const calm = { ...profile.stress, delayDays: 0, emergency: { ...profile.stress.emergency, amount: 0n } };
  const noDraft: Draft = { initiateOn: profile.asOf, total: 0n, byCard: {} };

  const baseline = requiredPath(profile, applyStress(profile, calm), noDraft);
  const baselineCaps = capacities(profile, applyStress(profile, calm));
  const candidate = requiredPath(profile, events, profile.draft);
  const caps = capacities(profile, events);
  const cycle = cyclePaths(profile, events, profile.draft);

  const cycleSlots = slotsFor(profile, [], Object.fromEntries(profile.cards.map((c) => [c.id, c.minimumDue ?? 0n])));
  const strategies = [];
  if (cycleSlots && profile.cards.length > 1 && caps.cycle > 0n) {
    const cleared = clearSmallestBill(cycleSlots, caps.cycle);
    const entries: [string, string, Split][] = [
      ["equal-amounts", "Equal amounts", equalAmounts(cycleSlots, caps.cycle)],
      ["equal-usage", "Equal utilisation", equalUsage(cycleSlots, caps.cycle)],
      ["clear-bill", `Clear ${cardName(profile.cards.find((c) => c.id === cleared.clearedCardId)!)}'s bill`, cleared.split],
    ];
    for (const [id, label, split] of entries) {
      const paid = profile.cards.map((c) =>
        cardStateAt(c, [{ id, cardId: c.id, amount: split[c.id], initiateOn: profile.asOf, postOn: profile.asOf, kind: "top_up", reason: id }], null),
      );
      strategies.push({
        id,
        label,
        split,
        cards: paid,
        usage: usageFor(profile.cards, Object.fromEntries(paid.map((s) => [s.cardId, s.current]))),
        openStatements: paid.filter((s) => (s.billed ?? 0n) > 0n).length,
      });
    }
  }

  // The same budget, split to even out usage, replayed under the current scenario for comparison.
  const evenSlots = slotsFor(profile, [], {});
  const alternative =
    evenSlots && profile.cards.length > 1 && profile.draft.total > 0n
      ? option(profile, events, "balance", "Split to even out usage", equalUsage(evenSlots, profile.draft.total))
      : null;

  const warnings = horizonWarnings(profile, events);
  const unpaid = cycle.early.final.unpaidBilled;
  if (unpaid !== null && unpaid > 0n)
    warnings.push(`${formatINR(unpaid)} of the billed amount would stay unpaid. Interest may apply and the interest-free period may be lost. Fees are unknown and not included.`);

  if (candidate.trimmed > 0n)
    warnings.push(`${formatINR(candidate.trimmed)} of the proposal would overpay a card, because a required amount has to be paid separately first. Schedules leave that amount out.`);

  const usage = usageFor(profile.cards, {});
  const dueDates = profile.cards.map((c) => c.dueOn).filter((d): d is string => !!d && d >= profile.asOf).sort();
  const trace = [
    `Current cash ${formatINR(profile.openingCash)} on ${formatDate(profile.asOf, true)}, reserve ${formatINR(profile.reserve)}.`,
    `Early capacity: ${formatINR(caps.early)}, limited by ${caps.earlyBinding.label} on ${formatDate(caps.earlyBinding.date)}.`,
    `Cycle capacity: ${formatINR(caps.cycle)}, limited by ${caps.cycleBinding.label} on ${formatDate(caps.cycleBinding.date)}.`,
    `Posting lag ${profile.postingLagDays} day(s). Rules ${REPORTING_RULES.version}, engine ${ENGINE_VERSION}.`,
  ];

  return {
    engineVersion: ENGINE_VERSION,
    reportingRuleVersion: REPORTING_RULES.version,
    health: {
      usage,
      billed: profile.cards.some((c) => c.statementDue === null) ? null : sum(profile.cards.map((c) => c.statementDue!)),
      minimums: profile.cards.some((c) => c.minimumDue === null) ? null : sum(profile.cards.map((c) => c.minimumDue!)),
      nextDue: dueDates[0] ?? null,
      findings: findings(profile, baseline, baselineCaps),
    },
    capacity: caps,
    baseline,
    candidate,
    alternative,
    cycle: cycle.early,
    wait: cycle.wait,
    strategies,
    challenge: challenge(profile),
    repair: smallestRepair(profile, events),
    suggestion: suggestPayment(profile, events),
    target: planTarget(profile, events),
    stress: stressReport(profile),
    timing: compareTiming(profile, cycle.early, cycle.wait, caps.settleOn),
    warnings,
    assumptions: ASSUMPTIONS,
    trace,
  };
}

export type SimulationResult = ReturnType<typeof simulate>;
