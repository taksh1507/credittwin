// Prioritised findings: overdue and uncovered dues first, then bill and reserve risk, then optional goals.
import { formatDate } from "./date";
import { cardName } from "./ledger";
import { formatINR, formatPercent, positive, sum } from "./money";
import type { capacities, Path } from "./paths";
import type { CashEvent, Profile } from "./types";
import { usageFor } from "./usage";

export interface Finding {
  id: string;
  level: "critical" | "caution" | "info";
  title: string;
  amount: bigint | null;
  date: string | null;
  evidence: string;
  action: string;
}

export function findings(profile: Profile, baseline: Path, caps: ReturnType<typeof capacities>): Finding[] {
  const out: Finding[] = [];
  const add = (f: Finding) => out.push(f);
  const card = (id: string) => profile.cards.find((c) => c.id === id)!;

  for (const c of profile.cards)
    if (c.overdue > 0n || (c.dueOn && c.dueOn < profile.asOf && (c.minimumDue ?? 0n) > 0n)) {
      const amount = c.overdue > 0n ? c.overdue : c.minimumDue!;
      add({
        id: `overdue-${c.id}`, level: "critical", title: `${cardName(c)} is overdue`, amount, date: c.dueOn,
        evidence: `${formatINR(amount)} is already past its due date.`,
        action: "Pay this before anything optional and ask the issuer about your options.",
      });
    }

  for (const m of baseline.minimums)
    if ((m.status === "late" && !out.some((f) => f.id === `overdue-${m.cardId}`)) || m.status === "unfunded")
      add({
        id: `minimum-${m.cardId}`, level: "critical",
        title: m.status === "unfunded" ? `Not enough cash for ${cardName(card(m.cardId))}'s minimum` : `${cardName(card(m.cardId))}'s minimum may be late`,
        amount: m.required, date: m.dueOn,
        evidence: m.status === "unfunded" ? "The forecast cash balance is below zero when this payment is due." : "A payment started today would post after the due date.",
        action: "Pause optional payments and contact the issuer before the due date.",
      });

  for (const c of profile.cards) {
    const missing = [
      c.limit === null && "credit limit",
      c.statementDue === null && "statement amount",
      c.minimumDue === null && "minimum due",
      c.dueOn === null && "due date",
    ].filter(Boolean) as string[];
    if (missing.length)
      add({
        id: `missing-${c.id}`, level: "caution", title: `Add ${cardName(c)}'s ${missing.join(", ")}`, amount: null, date: null,
        evidence: "An unknown value is not treated as zero, so some results are withheld.",
        action: "Open Edit details and fill in the missing field.",
      });
  }

  const billed = sum(profile.cards.map((c) => c.statementDue ?? 0n));
  const unpaid = positive(billed - caps.cycle);
  if (unpaid > 0n)
    add({
      id: "full-bill", level: "caution", title: `You may not be able to pay the full bill`, amount: unpaid, date: caps.cycleBinding.date,
      evidence: `${formatINR(billed)} is billed, but only ${formatINR(caps.cycle)} fits before ${caps.cycleBinding.label} on ${formatDate(caps.cycleBinding.date)} with your reserve intact.`,
      action: "Plan the minimums first. Interest may apply to what stays unpaid and the interest-free period may be lost.",
    });

  if (baseline.cash.reserveGap > 0n)
    add({
      id: "reserve", level: baseline.cash.deficit > 0n ? "critical" : "caution",
      title: baseline.cash.deficit > 0n ? "Cash runs out in the forecast" : "Your reserve is not protected",
      amount: baseline.cash.deficit > 0n ? baseline.cash.deficit : baseline.cash.reserveGap,
      date: baseline.cash.firstBreach?.date ?? null,
      evidence: `${baseline.cash.firstBreach?.label ?? "Opening cash"} takes cash below ${formatINR(profile.reserve)}.`,
      action: "Review upcoming expenses before paying anything early.",
    });

  const usage = usageFor(profile.cards, {});
  if (usage.status === "ok" && profile.target && usage.balance! * 10000n > usage.limit! * BigInt(profile.target.usageBps))
    add({
      id: "usage", level: "info", title: `Utilisation is ${formatPercent(usage.balance!, usage.limit!)}`,
      amount: positive(usage.balance! - (usage.limit! * BigInt(profile.target.usageBps)) / 10000n),
      date: profile.target.postedBy,
      evidence: `${formatINR(usage.balance!)} used of ${formatINR(usage.limit!)}. Your chosen target is ${formatPercent(BigInt(profile.target.usageBps), 10000n)}.`,
      action: "See what reaching your target would take.",
    });

  return out;
}

/** Warns when the supplied events stop before the cycle can be fully checked. */
export function horizonWarnings(profile: Profile, events: CashEvent[]): string[] {
  const lastDue = profile.cards.reduce((d, c) => (c.dueOn && c.dueOn > d ? c.dueOn : d), profile.asOf);
  const out: string[] = [];
  if (!events.some((e) => e.on > lastDue))
    out.push("No events are supplied after the card due dates, so the forecast is incomplete beyond them.");
  else if (events.some((e) => e.kind === "emi") && !events.some((e) => e.kind === "emi" && e.on > lastDue))
    out.push("No EMI is supplied after the card due dates. Add the next one to check it.");
  return out;
}
