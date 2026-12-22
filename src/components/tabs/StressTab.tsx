"use client";

import { useState } from "react";
import { formatDate } from "@/domain/date";
import { formatINR } from "@/domain/money";
import { CONSTRAINT_LABELS } from "@/domain/stress";
import type { Result } from "../api";
import { CashChart } from "../CashChart";
import { useStore } from "../state";
import { Flag, rupees } from "../ui";

type Boundary = Result["stress"]["lag"][number];

export function StressTab() {
  const { profile, result, current } = useStore();
  const [full, setFull] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [plan, setPlan] = useState<"candidate" | "cycle">("candidate");
  if (!profile || !result) return null;
  const { stress } = result;
  const path = result[plan];
  const lastDue = path.cash.afterDuesOn;
  const firstIncomeAfter = path.rows.find((r) => r.type === "income")?.date ?? lastDue;
  const cut = firstIncomeAfter > lastDue ? firstIncomeAfter : lastDue;
  const rows = full ? path.rows : path.rows.filter((r) => r.date <= cut);
  const hidden = path.rows.length - rows.length;

  const show = (rowId: string) => {
    // Show whichever chart contains the row.
    if (!result[plan].rows.some((r) => r.id === rowId)) setPlan(plan === "candidate" ? "cycle" : "candidate");
    setFull(true);
    setHighlight(rowId);
    setTimeout(() => document.getElementById(`row-${rowId}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
  };

  const boundary = (b: Boundary) => (
    <div key={b.constraint} className="boundary">
      <h4>{CONSTRAINT_LABELS[b.constraint]}</h4>
      {b.alreadyFails ? (
        <Flag tone="bad">Already fails as entered{b.firstFail && b.firstFail.gap !== "0" ? ` (short by ${rupees(b.firstFail.gap)})` : ""}</Flag>
      ) : !b.firstFail ? (
        <Flag tone="good">Holds across the whole range tested, up to {b.lastPass?.label}</Flag>
      ) : (
        <div className="pair">
          <div className="pass"><span>Last that works</span><strong>{b.lastPass?.label}</strong></div>
          <div className="fail">
            <span>First that fails</span><strong>{b.firstFail.label}</strong>
            {b.firstFail.gap !== "0" && <small>Short by {rupees(b.firstFail.gap)}</small>}
          </div>
        </div>
      )}
      {b.firstFail?.row && (
        <button type="button" className="link" onClick={() => show(b.firstFail!.row!.id)}>
          See the ledger row: {b.firstFail.row.label}, {formatDate(b.firstFail.row.date)}
        </button>
      )}
    </div>
  );

  const spare = stress.emergency.spareForReserve;
  const firstFailingExpense = spare === null ? "" : formatINR(BigInt(spare) + 1n);
  const oneRupeeOver = formatINR(BigInt(profile.reserve) - 100n);
  const breach = path.cash.firstBreach;
  const summary = `Cash starts at ${rupees(path.rows[0].balance)}. Lowest point ${rupees(path.cash.lowest)} on ${formatDate(path.cash.lowestOn)}. ${
    breach ? `First below the reserve on ${formatDate(breach.date)} at ${breach.label}.` : "It never goes below the reserve."
  }`;

  return (
    <div className={`stack ${current ? "" : "stale"}`}>
      <section className="panel">
        <h2>Where this proposal breaks</h2>
        <p className="muted">Your proposal is held fixed while one thing changes at a time, on top of the scenario above.</p>
        {stress.salary && (
          <>
            <h3>Income arriving late (due {formatDate(stress.salary.baseDate)})</h3>
            <div className="boundaries">{stress.salary.boundaries.map(boundary)}</div>
          </>
        )}
        <h3>Unexpected expense on {formatDate(stress.emergency.on)}</h3>
        <p className="muted">
          Measured with the income-day top-up included.
          {stress.emergency.spareWithoutTopUp !== null && stress.emergency.spareWithoutTopUp !== spare
            ? ` If you skip the top-up, up to ${formatINR(stress.emergency.spareWithoutTopUp)} more fits.`
            : ""}
        </p>
        {spare === null ? (
          <Flag tone="bad">Cash already goes below the reserve, so there is no spare room</Flag>
        ) : (
          <div className="pair">
            <div className="pass"><span>Last that works</span><strong>{formatINR(spare)} more</strong></div>
            <div className="fail">
              <span>First that fails</span><strong>{firstFailingExpense} more</strong>
              <small>₹1 over leaves {oneRupeeOver} at the tightest point</small>
            </div>
          </div>
        )}
        {stress.emergency.breakRow && (
          <button type="button" className="link" onClick={() => show(stress.emergency.breakRow!.id)}>
            Tightest row: {stress.emergency.breakRow.label}, {formatDate(stress.emergency.breakRow.date)}
          </button>
        )}
        <h3>Slow posting</h3>
        <div className="boundaries">{stress.lag.map(boundary)}</div>
        {stress.notes.map((n) => <p key={n} className="note">{n}</p>)}
        {stress.snapshotOn && <p className="muted">The reporting date tested is {formatDate(stress.snapshotOn)}.</p>}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Cash after each event</h2>
          <div className="segmented" role="group" aria-label="Which plan to chart">
            <button type="button" aria-pressed={plan === "candidate"} onClick={() => setPlan("candidate")}>Proposal + minimums</button>
            <button type="button" aria-pressed={plan === "cycle"} onClick={() => setPlan("cycle")}>With income-day top-up</button>
          </div>
        </div>
        <CashChart rows={rows} reserve={profile.reserve} highlight={highlight} summary={summary} />
        <button type="button" className="btn small" onClick={() => setFull((f) => !f)}>
          {full ? "Show only up to the card due dates" : `Show the whole forecast${hidden ? ` (${hidden} more rows, including later EMIs)` : ""}`}
        </button>
        <p className="muted">Safety checks always use the whole forecast, even when the chart is shortened.</p>
        <div className="table-wrap">
          <table className="compare-table ledger">
            <caption className="sr-only">Dated cash ledger</caption>
            <thead><tr><th scope="col">Date</th><th scope="col">What happens</th><th scope="col">Change</th><th scope="col">Cash after</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} id={`row-${r.id}`} className={highlight === r.id ? "highlight" : undefined}>
                  <td>{formatDate(r.date)}</td>
                  <td>{r.label}{r.conditional ? <small className="muted"> · needs the same-day income first</small> : null}</td>
                  <td className="num">{r.type === "opening" ? "" : rupees(r.delta)}</td>
                  <td className="num">
                    {rupees(r.balance)}{" "}
                    {r.negative ? <Flag tone="bad">Below ₹0</Flag> : r.belowReserve ? <Flag tone="warn">Below reserve</Flag> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {result.warnings.map((w) => <p key={w} className="note">{w}</p>)}
    </div>
  );
}
