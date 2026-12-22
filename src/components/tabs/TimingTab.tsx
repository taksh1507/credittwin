"use client";

import { formatDate } from "@/domain/date";
import { useStore } from "../state";
import { cardLabel, Flag, rupees, TextField, usageText } from "../ui";

const PRESETS = ["2026-12-29", "2027-01-01", "2027-01-10"];

export function TimingTab() {
  const { profile, result, current, setProfile } = useStore();
  if (!profile || !result) return null;
  const t = result.timing;
  const review = profile.reviewOn;
  const setReview = (reviewOn: string | null) => setProfile((p) => ({ ...p, reviewOn }));
  const shown = t.references.filter((r) => r.on >= profile.asOf || r.on === t.relevant).slice(0, 7);
  const amounts = (path: typeof result.cycle) =>
    path.payments.map((p) => `${rupees(p.amount)} to ${cardLabel({ id: p.cardId })} on ${formatDate(p.initiateOn)}`);
  const tone = t.unresolved ? "warn" : t.recommendation === "wait" ? "good" : t.recommendation === "pay_early" ? "warn" : "plain";

  return (
    <div className="stack">
      <section className="panel">
        <h2>Pay now, or wait?</h2>
        <p id="review-label" className="muted">Is someone likely to look at your report on a particular day? This is optional.</p>
        <div className="chips" role="group" aria-labelledby="review-label">
          {PRESETS.filter((d) => d > profile.asOf).map((d) => (
            <button type="button" key={d} className="chip" aria-pressed={review === d} onClick={() => setReview(d)}>{formatDate(d)}</button>
          ))}
          <button type="button" className="chip" aria-pressed={review === null} onClick={() => setReview(null)}>Unknown</button>
        </div>
        <div className="form-grid">
          <TextField label="Custom review date" type="date" value={review ?? ""} onChange={(v) => setReview(v || null)} />
          <div className="field">
            <label htmlFor="timing-basis">What the issuer reports</label>
            <select id="timing-basis" value={profile.balanceBasis} onChange={(e) => setProfile((p) => ({ ...p, balanceBasis: e.target.value as typeof p.balanceBasis }))}>
              <option value="posted_by_reference_date">Balance posted by the reference date</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>
        </div>
      </section>

      <section className={`panel ${current ? "" : "stale"}`} aria-live="polite">
        <Flag tone={tone}>{t.recommendation === "wait" ? "Wait" : t.recommendation === "pay_early" ? "Pay early" : t.recommendation === "either" ? "No recommendation" : "No demonstrated difference"}</Flag>
        <p className="headline">{t.headline}</p>
        <ul className="plain-list">{t.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        <div className="two-up">
          <div>
            <h3>Start now</h3>
            <ul className="plain-list">{amounts(result.cycle).map((a) => <li key={a}>{a}</li>)}</ul>
          </div>
          <div>
            <h3>Wait for income</h3>
            <ul className="plain-list">{amounts(result.wait).map((a) => <li key={a}>{a}</li>)}</ul>
            <p className="muted">
              Cash after the due dates: {rupees(result.wait.cash.afterDues)}. Same total and same final balances as starting now.
            </p>
          </div>
        </div>
        <p className="muted">This comparison includes any salary delay and emergency set above.</p>
      </section>

      <section className="panel">
        <h2>Reporting dates (estimate)</h2>
        <div className="table-wrap">
          <table className="compare-table">
            <thead>
              <tr><th scope="col">Balance as of</th><th scope="col">Submitted by</th><th scope="col">Processed by</th><th scope="col">If you start now</th><th scope="col">If you wait</th></tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.on} className={r.on === t.relevant ? "highlight" : undefined}>
                  <th scope="row">{formatDate(r.on)}{r.on === t.relevant && <small> · latest before review</small>}</th>
                  <td>{formatDate(r.submitBy)}{r.fullFile ? " (full file)" : ""}</td>
                  <td>{formatDate(r.processedBy)}</td>
                  <td className="num">{usageText(r.early)}</td>
                  <td className="num">{usageText(r.wait)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">
          A modelling convention, not a promise: the issuer may report earlier, a submission may be rejected, and an app may display it later.
          {profile.balanceBasis === "unknown" ? ` With an unknown balance basis, ${usageText(t.priorUsage)} may still be shown on any of these dates.` : ""}
        </p>
      </section>
    </div>
  );
}
