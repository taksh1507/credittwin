"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatDate } from "@/domain/date";
import { formatPercent } from "@/domain/money";
import { api, newKey, RequestError, type PlanDetail as Plan } from "./api";
import { ObservationForm, SampleEvidence, type Send } from "./EvidenceForms";
import { useStore } from "./state";
import { cardLabel, Details, Flag, rupees, usageText } from "./ui";

const EVIDENCE: Record<string, [tone: "good" | "warn" | "bad" | "plain", label: string]> = {
  match: ["good", "Matches forecast"],
  discrepancy: ["bad", "Discrepancy"],
  pending_posting: ["warn", "Posting not confirmed"],
  await_newer: ["plain", "Await newer data"],
  stale_check: ["warn", "Check for an update"],
  predates_plan: ["plain", "Before this plan"],
  recorded: ["plain", "Recorded"],
  review_flag: ["bad", "Needs review"],
};
const ACTION_STATUS = { planned: "Not started", initiated: "Started", partly_posted: "Partly posted", posted: "Posted", posted_late: "Posted late" };
const MINIMUM = { met: ["good", "Met"], pending: ["warn", "Not yet confirmed"], not_confirmed_by_due: ["bad", "Not confirmed by the due date"], unknown: ["plain", "Unknown"] } as const;

export function PlanDetail({ id }: { id: string }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [failure, setFailure] = useState<RequestError | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const keys = useRef(new Map<string, string>());
  const { status, setProfile, setParentPlan, setPlans, expire } = useStore();
  const router = useRouter();
  const ready = status !== "starting";

  useEffect(() => {
    // Wait for the session to exist before asking for a plan it owns.
    if (!ready) return;
    let live = true;
    api.plan(id).then(
      (loaded) => {
        if (!live) return;
        setPlan(loaded);
        setFailure(null);
      },
      (error: RequestError) => {
        if (!live) return;
        if (error.status === 401) expire();
        setFailure(error);
      },
    );
    return () => {
      live = false;
    };
  }, [ready, id, attempt, expire]);

  const send: Send = async (records) => {
    setBusy(true);
    setFields({});
    setNotice(null);
    try {
      let latest = plan;
      for (const observation of records) {
        const signature = `${latest?.progress.timeline.length}:${JSON.stringify(observation)}`;
        if (!keys.current.has(signature)) keys.current.set(signature, newKey());
        latest = await api.observe(id, { idempotencyKey: keys.current.get(signature), observation });
        setPlan(latest);
      }
      setPlans((plans) => plans.map((p) => (p.id === id ? { ...p, observations: latest!.progress.timeline.length } : p)));
      setNotice("Saved.");
      return true;
    } catch (e) {
      const error = e as RequestError;
      if (error.status === 401) expire();
      setFields(Object.keys(error.fields).length ? error.fields : { request: error.message });
      setNotice(error.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (failure)
    return (
      <section className="empty">
        <h1>{failure.status === 404 ? "Plan not found" : "Could not load this plan"}</h1>
        <p>{failure.message}</p>
        <div className="actions">
          {failure.status !== 404 && <button type="button" className="btn primary" onClick={() => setAttempt((n) => n + 1)}>Retry</button>}
          <Link href="/progress" className="btn">All saved plans</Link>
        </div>
      </section>
    );
  if (!plan) return <div className="loading" role="status"><span className="spinner" aria-hidden="true" /> Loading the saved plan…</div>;

  const { progress, input } = plan;
  const revise = () => {
    setProfile(() => structuredClone(input) as never);
    setParentPlan({ id: plan.id, label: plan.label });
    router.push("/plan");
  };

  return (
    <>
      <p><Link href="/progress">← All saved plans</Link></p>
      <div className="page-head">
        <div>
          <h1>{plan.label}</h1>
          <p className="muted">Made on {formatDate(input.asOf, true)}. Tick each payment when you make it. A tick records it on the planned date.</p>
        </div>
        <button type="button" className="btn" onClick={revise}>Change this plan</button>
      </div>

      <section className="panel">
        <h2>✅ Your to-do list</h2>
        <ul className="action-list">
          {progress.actions.map((a) => {
            const name = progress.cards.find((c) => c.cardId === a.cardId)?.name ?? a.cardId;
            const toStart = a.remainingToInitiate !== "0";
            const toPost = !toStart && a.remainingToPost !== "0";
            return (
              <li key={a.actionId}>
                <div>
                  <strong className="num">Pay {rupees(a.planned)} to {name}</strong>
                  <small>on {formatDate(a.initiateOn)}, should reach the card {formatDate(a.postOn)}</small>
                </div>
                <div>
                  {toStart ? (
                    <button type="button" className="btn primary" disabled={busy} onClick={() => send([{ type: "initiation", actionId: a.actionId, amount: a.remainingToInitiate, on: a.initiateOn }])}>I paid this</button>
                  ) : toPost ? (
                    <button type="button" className="btn" disabled={busy} onClick={() => send([{ type: "posting", actionId: a.actionId, amount: a.remainingToPost, on: a.postOn }])}>It reached my card</button>
                  ) : (
                    <Flag tone="good">Done</Flag>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {notice && <p role="status" className={Object.keys(fields).length ? "error-text" : "note"}>{notice}</p>}
      </section>

      <Details title="Check against your bank or credit report (optional)">
      <section className="panel">
        <h2>Original, projected, observed</h2>
        <div className="table-wrap">
          <table className="compare-table stack-table">
            <thead><tr><th scope="col">Card</th><th scope="col">Original</th><th scope="col">Projected after plan</th><th scope="col">Latest observed</th><th scope="col">Minimum</th><th scope="col">Bill not yet paid</th></tr></thead>
            <tbody>
              {progress.cards.map((c) => (
                <tr key={c.cardId}>
                  <th scope="row">{c.name}</th>
                  <td className="num" data-label="Original">{rupees(c.originalBalance)}</td>
                  <td className="num" data-label="Projected after plan">{rupees(c.projectedBalance)}</td>
                  <td data-label="Latest observed">
                    {c.observed ? (
                      <div>
                        <span className="num">{rupees(c.observed.balance)}</span> <small>as of {formatDate(c.observed.reportedOn)}</small>
                        <div><Flag tone={EVIDENCE[c.observed.status][0]}>{EVIDENCE[c.observed.status][1]}</Flag></div>
                      </div>
                    ) : (
                      <span className="muted">No evidence yet</span>
                    )}
                  </td>
                  <td data-label="Minimum">
                    <div>
                      <Flag tone={MINIMUM[c.minimum][0]}>{MINIMUM[c.minimum][1]}</Flag>
                      {c.minimumOutstanding !== null && c.minimumOutstanding !== "0" && <small> {rupees(c.minimumOutstanding)} outstanding</small>}
                    </div>
                  </td>
                  <td className="num" data-label="Bill not yet paid">{rupees(c.unpaidBilled)}</td>
                </tr>
              ))}
              <tr>
                <th scope="row">Combined usage</th>
                <td className="num" data-label="Original">{usageText(progress.usage.original)}</td>
                <td className="num" data-label="Projected after plan">{usageText(progress.usage.projected)}</td>
                <td colSpan={3} data-label="Latest observed">
                  {progress.usage.observed && progress.usage.observedOn ? (
                    <span>
                      <span className="num">{usageText(progress.usage.observed)}</span> observed for {formatDate(progress.usage.observedOn)}; forecast for that date was{" "}
                      {usageText(progress.usage.projectedOnSameDate!)}
                    </span>
                  ) : (
                    <span className="muted">Needs a record for every card with the same reporting date</span>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <h2>Planned payments</h2>
        <ul className="action-list">
          {progress.actions.map((a) => (
            <li key={a.actionId}>
              <div>
                <strong className="num">{cardLabel({ id: a.cardId })} · {rupees(a.planned)}</strong>
                <small>Start {formatDate(a.initiateOn)}, expected {formatDate(a.postOn)}</small>
              </div>
              <div>
                <Flag tone={a.status === "posted" ? "good" : a.status === "planned" ? "plain" : "warn"}>{ACTION_STATUS[a.status]}</Flag>
                <small className="num">
                  Started {rupees(a.initiated)} · posted {rupees(a.posted)}
                  {a.remainingToPost !== "0" ? ` · ${rupees(a.remainingToPost)} remaining` : ""}
                </small>
              </div>
            </li>
          ))}
        </ul>
        {plan.result.warnings.map((w) => <p key={w} className="note">{w}</p>)}
      </section>

      <section className="panel">
        <h2>Add evidence</h2>
        <p className="muted">Records are appended. Nothing you add rewrites the forecast or earlier records.</p>
        <Details title="Fictional sample observations (add in order)" open>
          <SampleEvidence plan={plan} send={send} busy={busy} />
        </Details>
        <Details title="Enter your own observation">
          <ObservationForm plan={plan} send={send} busy={busy} fields={fields} />
        </Details>
      </section>

      <section className="panel">
        <h2>Timeline</h2>
        {progress.timeline.length === 0 ? (
          <p className="muted">Nothing recorded yet. Missing evidence is not treated as a problem.</p>
        ) : (
          <ol className="timeline">
            {progress.timeline.map((t) => (
              <li key={t.id}>
                <span className="seq">{t.seq}</span>
                <div>
                  <Flag tone={EVIDENCE[t.assessment.status][0]}>{EVIDENCE[t.assessment.status][1]}</Flag>
                  <p>
                    {t.data.type === "balance" && (
                      <strong>{cardLabel(input.cards.find((c) => c.id === (t.data as { cardId: string }).cardId)!)} {rupees(t.data.balance)} as of {formatDate(t.data.reportedOn)}, viewed {formatDate(t.data.viewedOn)}. </strong>
                    )}
                    {t.assessment.message}
                  </p>
                  <small className="muted">
                    {"source" in t.data ? `${t.data.source} · ` : ""}recorded {new Date(t.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                    {t.assessment.predicted !== null ? ` · forecast ${rupees(t.assessment.predicted)}` : ""}
                  </small>
                </div>
              </li>
            ))}
          </ol>
        )}
        <p className="muted">
          A match confirms only that balance. It cannot show what caused any score change.
          {input.cards.every((c) => c.limit) ? ` Original usage was ${formatPercent(input.cards.reduce((a, c) => a + BigInt(c.current), 0n), input.cards.reduce((a, c) => a + BigInt(c.limit!), 0n))}.` : ""}
        </p>
      </section>
      </Details>
    </>
  );
}
