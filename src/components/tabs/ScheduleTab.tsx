"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { formatDate } from "@/domain/date";
import { api, newKey, RequestError } from "../api";
import { useStore } from "../state";
import { cardLabel, Flag, rupees } from "../ui";

export type ScheduleKind = "cycle" | "wait" | "required" | "target";

const OPTIONS: [ScheduleKind, string, string][] = [
  ["cycle", "Start now, top up on income day", "Your proposal, then as much of the bill as the reserve allows"],
  ["wait", "Wait for income", "Same total and final balances, paid later"],
  ["required", "Only my proposal and the minimums", "No top-up of the remaining bill"],
  ["target", "Reach my chosen target", "The payments from the goal tab"],
];

export function ScheduleTab({ kind, onKind }: { kind: ScheduleKind; onKind: (k: ScheduleKind) => void }) {
  const { profile, result, current, parentPlan, setParentPlan, setPlans, expire } = useStore();
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<{ signature: string; key: string } | null>(null);
  const router = useRouter();
  if (!profile || !result) return null;

  const path = kind === "wait" ? result.wait : kind === "required" ? result.candidate : result.cycle;
  const targetAllowed = ["feasible", "not_by_date"].includes(result.target.status);
  const payments = kind === "target" ? (targetAllowed ? result.target.schedule : []) : path.payments;
  const problems = kind === "target" ? [] : path.minimums.filter((m) => m.status === "late" || m.status === "unfunded");
  const defaultLabel = OPTIONS.find((o) => o[0] === kind)![1];

  const save = async () => {
    setBusy(true);
    setError(null);
    const body = { profile, schedule: kind, label: label.trim() || defaultLabel, parentPlanId: parentPlan?.id ?? null };
    // A retry of the same save reuses its key, so the server stores it only once.
    const signature = JSON.stringify(body);
    if (pending.current?.signature !== signature) pending.current = { signature, key: newKey() };
    try {
      const { id, plan } = await api.savePlan({ ...body, idempotencyKey: pending.current.key });
      setPlans((plans) => [{ ...plan, observations: 0 }, ...plans.filter((p) => p.id !== id)]);
      setParentPlan(null);
      router.push(`/progress/${id}`);
    } catch (e) {
      const failure = e as RequestError;
      if (failure.status === 401) expire();
      setError(failure.message);
      setBusy(false);
    }
  };

  const covers = (cardId: string, on: string) => {
    const card = profile.cards.find((c) => c.id === cardId)!;
    if (!card.dueOn) return "Balance";
    return on <= card.dueOn ? `Bill due ${formatDate(card.dueOn)}` : `Remaining bill, after its ${formatDate(card.dueOn)} due date`;
  };

  return (
    <div className="stack">
      <section className="panel">
        <h2>Choose the schedule to save</h2>
        <fieldset className="schedule-options">
          <legend className="sr-only">Schedule type</legend>
          {OPTIONS.map(([value, title, note]) => (
            <label key={value} className={kind === value ? "selected" : ""}>
              <input type="radio" name="schedule" checked={kind === value} disabled={value === "target" && !targetAllowed} onChange={() => onKind(value)} />
              <span><strong>{title}</strong><small>{value === "target" && !targetAllowed ? "No feasible target schedule" : note}</small></span>
            </label>
          ))}
        </fieldset>
      </section>

      <section className={`panel ${current ? "" : "stale"}`}>
        <h2>Proposed actions</h2>
        {payments.length === 0 ? (
          <p>No payments in this schedule.</p>
        ) : (
          <div className="table-wrap">
            <table className="compare-table schedule-table stack-table">
              <thead><tr><th scope="col">Card</th><th scope="col">Amount</th><th scope="col">Start on</th><th scope="col">Expected to post</th><th scope="col">Covers</th><th scope="col">Why</th></tr></thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <th scope="row">{cardLabel({ id: p.cardId })}</th>
                    <td className="num" data-label="Amount">{rupees(p.amount)}</td>
                    <td data-label="Start on">{formatDate(p.initiateOn)}</td>
                    <td data-label="Expected to post">{formatDate(p.postOn)}</td>
                    <td data-label="Covers">{covers(p.cardId, p.postOn)}</td>
                    <td data-label="Why">{p.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {kind !== "target" && (
          <p>
            Cash after the due dates {rupees(path.cash.afterDues)}; lowest {rupees(path.cash.lowest)}; unpaid bill {rupees(path.final.unpaidBilled)}.
          </p>
        )}
        {problems.length > 0 && <Flag tone="bad">This schedule leaves a minimum late or unfunded</Flag>}
        {kind !== "target" && path.cash.reserveGap !== "0" && <Flag tone="warn">{rupees(path.cash.reserveGap)} below your reserve</Flag>}
        <p className="note">This is a plan, not a payment. Nothing is sent to any bank. Coverage is conditional until you confirm posting.</p>

        <div className="save-row">
          <div className="field">
            <label htmlFor="plan-label">Name this plan</label>
            <input id="plan-label" value={label} maxLength={80} placeholder={defaultLabel} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <button type="button" className="btn primary" onClick={save} disabled={busy || !current || payments.length === 0}>
            {busy ? "Saving…" : "Save this plan"}
          </button>
        </div>
        {parentPlan && (
          <p>
            Saves as a new revision of “{parentPlan.label}”. The original stays unchanged.{" "}
            <button type="button" className="link" onClick={() => setParentPlan(null)}>Save as a separate plan instead</button>
          </p>
        )}
        {error && (
          <div className="banner bad" role="alert">
            <span>{error}</span>
            <button type="button" className="btn small" onClick={save}>Retry save</button>
          </div>
        )}
      </section>
    </div>
  );
}
