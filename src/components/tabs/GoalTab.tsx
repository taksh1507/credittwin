"use client";

import { useState } from "react";
import { formatDate } from "@/domain/date";
import { formatINR, formatPercent } from "@/domain/money";
import { useStore } from "../state";
import { cardLabel, Flag, rupees, Stat, TextField } from "../ui";

const STATUS: Record<string, [tone: "good" | "warn" | "bad", text: string]> = {
  met_already: ["good", "You already meet this target"],
  met_at_risk: ["warn", "Target met, but not financially safe"],
  feasible: ["good", "Reachable by your date"],
  not_by_date: ["warn", "Not by this date"],
  at_risk: ["bad", "Not safe with this forecast"],
  infeasible: ["bad", "Out of reach in this cycle"],
  missed_cutoff: ["bad", "The posting cutoff has passed"],
  blocked: ["warn", "More information needed"],
  no_target: ["warn", "No target chosen"],
};

export function GoalTab({ onSave }: { onSave: () => void }) {
  const { profile, result, current, setProfile } = useStore();
  const [typed, setTyped] = useState<string | null>(null);
  // Keep what is being typed only while it still agrees with the stored target.
  const stored = profile?.target ? String(profile.target.usageBps / 100) : "20";
  const agrees = typed !== null && (typed === "" || Math.round(Number(typed) * 100) === profile?.target?.usageBps);
  const percent = agrees ? typed : stored;
  if (!profile || !result) return null;
  const t = result.target;
  const date = profile.target?.postedBy ?? profile.asOf;

  const setTarget = (usageBps: number, postedBy: string) => setProfile((p) => ({ ...p, target: { usageBps, postedBy } }));
  const changePercent = (text: string) => {
    setTyped(text);
    const bps = Math.round(Number(text) * 100);
    if (text !== "" && bps >= 0 && bps <= 10000) setTarget(bps, date);
  };
  const [tone, text] = STATUS[t.status];
  const known = !["blocked", "no_target"].includes(t.status);

  return (
    <div className="stack">
      <section className="panel">
        <h2>Work backwards from a goal</h2>
        <div className="form-grid">
          <TextField label="Your chosen target (% of limits used)" type="number" min={0} max={100} value={percent} onChange={changePercent} />
          <TextField label="Posted by" type="date" value={date} onChange={(v) => v && v >= profile.asOf && setTarget(profile.target?.usageBps ?? 2000, v)} />
        </div>
        <p className="muted">No percentage is universally right. This is a goal you choose, with no promised effect on any score.</p>
      </section>

      <section className={`panel ${current ? "" : "stale"}`} aria-live="polite">
        <Flag tone={tone}>{text}</Flag>
        {known && t.required !== "0" && (
          <>
            <p className="formula num">
              {rupees(t.totalBalance)} owed − {rupees(t.allowedBalance)} allowed ({formatPercent(BigInt(t.usageBps), 10000n)} of {rupees(t.totalLimit)}) = <strong>{rupees(t.required)}</strong>
            </p>
            <div className="stats">
              <Stat label="Payment required" value={rupees(t.required)} />
              <Stat label={`Fits by ${formatDate(t.postedBy)}`} value={rupees(t.maxByDate)} note={t.limitingRow ? `Limited by ${t.limitingRow.label}, ${formatDate(t.limitingRow.date)}` : undefined} />
              <Stat label="Extra funding needed" value={rupees(t.gap)} tone={t.gap === "0" ? "good" : "warn"} />
              <Stat label="Earliest posting date" value={t.earliestPosting ? formatDate(t.earliestPosting) : "None"} note="Under these assumptions" />
            </div>
          </>
        )}
        <ul className="plain-list">{t.messages.map((m) => <li key={m}>{m}</li>)}</ul>
        {t.status === "infeasible" && t.bestBpsByDate !== null && <p>The lowest usage reachable by {formatDate(t.postedBy)} is about {formatPercent(BigInt(t.bestBpsByDate), 10000n)}.</p>}
        {t.status === "not_by_date" && t.bestBpsByDate !== null && (
          <p>
            Options: move the date to {t.earliestPosting ? formatDate(t.earliestPosting) : "a later income date"}, or accept about {formatPercent(BigInt(t.bestBpsByDate), 10000n)} by {formatDate(t.postedBy)}.
          </p>
        )}
        {known && t.cashAfterHorizon !== null && t.horizonEnd && t.required !== "0" && (
          <p>
            Paying {rupees(t.required)} would leave <strong className="num">{rupees(t.cashAfterHorizon)}</strong> after the last supplied expense on {formatDate(t.horizonEnd)}.
          </p>
        )}
      </section>

      {t.schedule.length > 0 && (
        <section className="panel">
          <h2>Payments that would get there</h2>
          <div className="table-wrap">
            <table className="compare-table">
              <thead><tr><th scope="col">Card</th><th scope="col">Amount</th><th scope="col">Start</th><th scope="col">Expected to post</th></tr></thead>
              <tbody>
                {t.schedule.map((p) => (
                  <tr key={p.id}>
                    <th scope="row">{cardLabel({ id: p.cardId })}</th>
                    <td className="num">{rupees(p.amount)}</td>
                    <td>{formatDate(p.initiateOn)}</td>
                    <td>{formatDate(p.postOn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.capacity.cycle !== t.required && (
            <p className="muted">Using the full cycle budget of {formatINR(result.capacity.cycle)} instead would leave less owed. Either way, unpaid billed amounts may attract charges.</p>
          )}
          {["feasible", "not_by_date"].includes(t.status) && <button type="button" className="btn" onClick={onSave} disabled={!current}>Review and save this goal schedule</button>}
        </section>
      )}
    </div>
  );
}
