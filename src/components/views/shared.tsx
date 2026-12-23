"use client";

// Pieces used by several screens: the score card, the usage overview, split columns and due dates.
import type { ReactNode } from "react";
import { Pencil } from "lucide-react";
import type { WireProfile } from "@/domain/schema";
import { addDays } from "@/domain/date";
import { BUREAU, scoreSummary, type DataSet, type ScoreEntry } from "@/domain/scores";
import type { Result, WirePath } from "@/client/api";
import { CardChip, Scale, ScoreGauge, Waves } from "@/components/ui/art";
import { day, fullDay, labelOf, plural, rupees, usageShare, usageText } from "@/components/ui/format";

export function scorePill(dataSet: DataSet | null, has: boolean) {
  if (!has) return "Optional";
  return dataSet === "demo" ? "Sample entry" : "Your entry";
}

export function ScoreBoard({ entries, dataSet, footer }: { entries: ScoreEntry[]; dataSet: DataSet | null; footer?: ReactNode }) {
  const { latest } = scoreSummary(entries);
  return (
    <div className="box scoreboard dark">
      <Waves />
      <div className="between">
        <div className="label">{BUREAU.split(" ").at(-1)} score</div>
        <span className="pill">
          <Pencil size={14} aria-hidden="true" />
          {scorePill(dataSet, !!latest)}
        </span>
      </div>
      <ScoreGauge score={latest?.score ?? null} caption={latest ? fullDay(latest.reportDate) : "Not entered"} />
      {footer}
    </div>
  );
}

export function UsageFacts({ result }: { result: Result }) {
  const u = result.health.usage;
  if (u.status !== "ok")
    return (
      <>
        <h2 className="top">Utilisation can’t be shown yet.</h2>
        <p className="mt">{u.messages.join(" ")}</p>
      </>
    );
  return (
    <>
      <h2 className="top">You’re using {usageText(u)} of your limit.</h2>
      <p className="mt">{rupees(u.balance)} owed across {rupees(u.limit)} of credit.</p>
      <Scale share={usageShare(u)} label={`${usageText(u)} of the combined limit is used`} />
      <div className="between">
        <small>₹0</small>
        <small>{rupees(u.limit)}</small>
      </div>
    </>
  );
}

export function SplitColumns({ cards, byCard }: { cards: WireProfile["cards"]; byCard: Record<string, string> }) {
  return (
    <div className="split">
      {cards.map((c, i) => (
        <div key={c.id}>
          <div className="row gap">
            <CardChip id={c.id} index={i} />
            <b>{labelOf(cards, c.id)}</b>
          </div>
          <div className="num mt">{rupees(byCard[c.id] ?? "0")}</div>
        </div>
      ))}
    </div>
  );
}

/** "4–5 Jan", "4 Jan" or "30 Dec – 5 Jan". */
export function dueRange(dates: string[]) {
  const sorted = [...new Set(dates)].sort();
  if (!sorted.length) return "";
  const [first, last] = [sorted[0], sorted.at(-1)!];
  if (first === last) return day(first);
  if (first.slice(0, 7) === last.slice(0, 7)) return `${Number(first.slice(8))}–${day(last)}`;
  return `${day(first)} – ${day(last)}`;
}

export const uncovered = (path: WirePath) => path.minimums.filter((m) => m.status === "late" || m.status === "unfunded");

/** The part of a card's minimum that the payment made now does not cover by itself. Null when unknown. */
export const shortToday = (path: WirePath, cardId: string) => {
  const check = path.minimums.find((m) => m.cardId === cardId);
  return check ? check.outstandingAfterDraft : null;
};

/** "salary delayed 7 days, to 6 Jan, with a ₹5,000 extra expense on 25 Dec", or "salary on 30 Dec". */
export function scenarioText(profile: WireProfile, delayDays = profile.stress.delayDays) {
  const income = profile.events.find((e) => e.id === profile.stress.salaryEventId);
  const { amount, on } = profile.stress.emergency;
  const salary = !income
    ? "no salary date to delay"
    : delayDays > 0
      ? `salary delayed ${plural(delayDays, "day")}, to ${day(addDays(income.on, delayDays))}`
      : `salary on ${day(income.on)}`;
  return amount === "0" ? salary : `${salary}, with a ${rupees(amount)} extra expense on ${day(on)}`;
}

/** How the engine's smallest correction changes today's payment. */
export function correctionText(profile: WireProfile, repair: Result["repair"]) {
  const proposed = repair.proposed;
  if (!proposed) return repair.explanation.join(" ");
  if (proposed.total !== profile.draft.total) {
    const parts = profile.cards.map((c) => `${labelOf(profile.cards, c.id)} ${rupees(proposed.byCard[c.id] ?? "0")}`).join(", ");
    return `Lower today’s payment from ${rupees(profile.draft.total)} to ${rupees(proposed.total)}: ${parts}.`;
  }
  const move = repair.transfers[0];
  return move
    ? `Move ${rupees(move.amount)} of today’s payment from ${labelOf(profile.cards, move.from)} to ${labelOf(profile.cards, move.to)}.`
    : (repair.explanation.at(-1) ?? "");
}
