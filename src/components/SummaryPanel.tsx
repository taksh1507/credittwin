"use client";

import { formatDate } from "@/domain/date";
import { useStore } from "./state";
import { cardLabel, Flag, rupees, toneFor, usageText } from "./ui";

/** Persistent state of the current proposal, visible next to every tab. */
export function SummaryPanel({ onSave }: { onSave: () => void }) {
  const { profile, result, current } = useStore();
  if (!profile || !result) return null;
  const { candidate } = result;
  const unmet = candidate.minimums.filter((m) => m.status === "late" || m.status === "unfunded");
  const unknown = candidate.minimums.some((m) => m.status === "unknown");
  const planned = candidate.minimums.filter((m) => m.status === "planned");

  return (
    <aside className={`summary ${current ? "" : "stale"}`} aria-label="Proposal summary">
      <h2>Your proposal</h2>
      <dl className="summary-pay">
        {profile.cards.map((c, i) => (
          <div key={c.id}>
            <dt><span className={`dot tone-${toneFor(i)}`} aria-hidden="true" />{cardLabel(c)}</dt>
            <dd className="num">{rupees(profile.draft.byCard[c.id] ?? "0")}</dd>
          </div>
        ))}
        <div className="total">
          <dt>On {formatDate(profile.draft.initiateOn)}</dt>
          <dd className="num">{rupees(profile.draft.total)}</dd>
        </div>
      </dl>
      <ul className="summary-status">
        <li>
          {unmet.length ? (
            <Flag tone="bad">A minimum is not covered</Flag>
          ) : unknown ? (
            <Flag tone="warn">Minimums cannot be checked</Flag>
          ) : planned.length ? (
            <Flag tone="warn">{planned.length} minimum still to pay</Flag>
          ) : (
            <Flag tone="good">Minimums covered when posted</Flag>
          )}
        </li>
        <li>
          {candidate.cash.deficit !== "0" ? (
            <Flag tone="bad">{rupees(candidate.cash.deficit)} cash shortfall</Flag>
          ) : candidate.cash.reserveGap !== "0" ? (
            <Flag tone="warn">{rupees(candidate.cash.reserveGap)} below reserve</Flag>
          ) : (
            <Flag tone="good">Reserve protected</Flag>
          )}
        </li>
      </ul>
      <dl className="summary-facts">
        <div><dt>Lowest cash</dt><dd className="num">{rupees(candidate.cash.lowest)} <small>on {formatDate(candidate.cash.lowestOn)}</small></dd></div>
        <div><dt>Usage after it posts</dt><dd className="num">{usageText(candidate.snapshot.usage)}</dd></div>
      </dl>
      <button type="button" className="btn primary block" onClick={onSave} disabled={!current}>Review schedule and save</button>
    </aside>
  );
}
