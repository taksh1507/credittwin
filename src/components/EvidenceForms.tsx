"use client";

// Manual and sample evidence entry. Sample values are derived from the saved plan, never typed in.
import { useState } from "react";
import { addDays, formatDate } from "@/domain/date";
import { cardStateAt } from "@/domain/ledger";
import { formatINR } from "@/domain/money";
import { referenceFor, referencesBetween } from "@/domain/timing";
import type { PlanDetail } from "./api";
import { cardLabel, MoneyField, TextField } from "./ui";

export type Send = (observations: Record<string, unknown>[]) => Promise<boolean>;

function samples(plan: PlanDetail) {
  const actions = plan.result.actions;
  const cards = plan.input.cards;
  const early = actions.filter((a) => a.initiateOn === plan.input.draft.initiateOn);
  if (!early.length) return [];
  const post = early[0].postOn;
  const reference = referencesBetween(post, addDays(post, 40))[0].on;
  const processed = referenceFor(reference).processedBy;
  const predicted = (cardId: string) => {
    const card = cards.find((c) => c.id === cardId)!;
    const paid = actions
      .filter((a) => a.cardId === cardId && a.postOn <= reference)
      .map((a) => ({ ...a, amount: BigInt(a.amount) }));
    const state = { ...card, current: BigInt(card.current), statementDue: null, minimumDue: null, overdue: 0n, limit: null, reportedBalance: null };
    return cardStateAt(state, paid, null).current;
  };
  const [first, second] = [cards[0], cards[cards.length - 1]];
  const balance = (card: typeof first, value: bigint | string, reportedOn: string, viewedOn: string) => ({
    type: "balance", cardId: card.id, balance: value.toString(), reportedOn, viewedOn, source: "Sample report (fictional)",
  });
  const out: { label: string; records: Record<string, unknown>[] }[] = [
    {
      label: `Confirm the ${formatDate(plan.input.draft.initiateOn)} payments started and posted`,
      records: early.flatMap((a) => [
        { type: "initiation", actionId: a.id, amount: a.amount, on: a.initiateOn },
        { type: "posting", actionId: a.id, amount: a.amount, on: a.postOn },
      ]),
    },
    {
      label: `${cardLabel(first)} reports ${formatINR(predicted(first.id))} as of ${formatDate(reference)}`,
      records: [balance(first, predicted(first.id), reference, addDays(reference, 5))],
    },
  ];
  if (second.lastReportedOn && second.reportedBalance !== null) {
    for (const viewed of [addDays(reference, 5), addDays(processed, 2)])
      out.push({
        label: `${cardLabel(second)} still shows ${formatDate(second.lastReportedOn)}, viewed ${formatDate(viewed)}`,
        records: [balance(second, second.reportedBalance, second.lastReportedOn, viewed)],
      });
  }
  const mismatch = predicted(second.id) + 150000n;
  out.push({
    label: `${cardLabel(second)} reports ${formatINR(mismatch)} as of ${formatDate(reference)}`,
    records: [balance(second, mismatch, reference, addDays(processed, 2))],
  });
  return out;
}

export function SampleEvidence({ plan, send, busy }: { plan: PlanDetail; send: Send; busy: boolean }) {
  const list = samples(plan);
  if (!list.length) return <p className="muted">Sample evidence is available for plans with a payment on the starting date.</p>;
  return (
    <ol className="samples">
      {list.map((s) => (
        <li key={s.label}>
          <span>{s.label}</span>
          <button type="button" className="btn small" disabled={busy} onClick={() => send(s.records)} aria-label={`Add sample: ${s.label}`}>Add</button>
        </li>
      ))}
    </ol>
  );
}

type Kind = "initiation" | "posting" | "balance" | "loan_status" | "score";
const KINDS: [Kind, string][] = [
  ["initiation", "Payment started"],
  ["posting", "Payment posted"],
  ["balance", "Account balance seen"],
  ["loan_status", "Loan status seen"],
  ["score", "Credit score seen"],
];

export function ObservationForm({ plan, send, busy, fields }: { plan: PlanDetail; send: Send; busy: boolean; fields: Record<string, string> }) {
  const asOf = plan.input.asOf;
  const [kind, setKind] = useState<Kind>("initiation");
  const [actionId, setActionId] = useState(plan.progress.actions[0]?.actionId ?? "");
  const [cardId, setCardId] = useState(plan.input.cards[0].id);
  const [amount, setAmount] = useState<string | null>(null);
  const [on, setOn] = useState(asOf);
  const [viewedOn, setViewedOn] = useState(addDays(asOf, 6));
  const [text, setText] = useState("");
  const [status, setStatus] = useState("closed");
  const [score, setScore] = useState("");
  const [local, setLocal] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocal(null);
    let record: Record<string, unknown>;
    if (kind === "initiation" || kind === "posting") {
      if (!amount) return setLocal("Enter the amount.");
      record = { type: kind, actionId, amount, on };
    } else if (kind === "balance") {
      if (amount === null) return setLocal("Enter the balance shown.");
      record = { type: kind, cardId, balance: amount, reportedOn: on, viewedOn, source: text.trim() || "Manual entry" };
    } else if (kind === "loan_status") {
      if (!text.trim()) return setLocal("Name the loan.");
      record = { type: kind, loan: text.trim(), status, reportedOn: on, viewedOn, source: "Manual entry" };
    } else {
      if (!score || !text.trim()) return setLocal("Enter the score and the bureau.");
      record = { type: kind, value: Number(score), bureau: text.trim(), observedOn: on };
    }
    if (await send([record])) {
      setAmount(null);
      setRound((n) => n + 1);
    }
  };

  const action = plan.progress.actions.find((a) => a.actionId === actionId);
  const serverErrors = Object.values(fields);

  return (
    <form onSubmit={submit} noValidate className="observation-form">
      <div className="form-grid">
        <div className="field">
          <label htmlFor="obs-kind">What did you see?</label>
          <select id="obs-kind" value={kind} onChange={(e) => { setKind(e.target.value as Kind); setAmount(null); setText(""); setLocal(null); setRound((n) => n + 1); }}>
            {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        {(kind === "initiation" || kind === "posting") && (
          <div className="field">
            <label htmlFor="obs-action">Which planned payment</label>
            <select id="obs-action" value={actionId} onChange={(e) => setActionId(e.target.value)}>
              {plan.progress.actions.map((a) => (
                <option key={a.actionId} value={a.actionId}>{cardLabel({ id: a.cardId })} · {formatINR(a.planned)} · {formatDate(a.initiateOn)}</option>
              ))}
            </select>
          </div>
        )}
        {kind === "balance" && (
          <div className="field">
            <label htmlFor="obs-card">Account</label>
            <select id="obs-card" value={cardId} onChange={(e) => setCardId(e.target.value)}>
              {plan.input.cards.map((c) => <option key={c.id} value={c.id}>{cardLabel(c)}</option>)}
            </select>
          </div>
        )}
        {kind === "loan_status" && (
          <>
            <TextField label="Loan" value={text} onChange={setText} />
            <div className="field">
              <label htmlFor="obs-status">Shown as</label>
              <select id="obs-status" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="closed">Closed (with closure evidence)</option>
                <option value="active">Still active</option>
              </select>
            </div>
          </>
        )}
        {kind === "score" && (
          <>
            <TextField label="Score (300–900)" type="number" value={score} onChange={setScore} />
            <TextField label="Bureau" value={text} onChange={setText} />
          </>
        )}
        {(kind === "initiation" || kind === "posting" || kind === "balance") && (
          <MoneyField
            key={round}
            label={kind === "balance" ? "Balance shown" : "Amount"}
            value={amount}
            optional
            onChange={setAmount}
            hint={action && kind !== "balance" ? `${formatINR(kind === "initiation" ? action.remainingToInitiate : BigInt(action.initiated) - BigInt(action.posted))} available to record` : undefined}
          />
        )}
        <TextField label={kind === "balance" || kind === "loan_status" ? "Account reporting date" : "Date"} type="date" value={on} onChange={(v) => v && setOn(v)} />
        {(kind === "balance" || kind === "loan_status") && <TextField label="Date you viewed it" type="date" value={viewedOn} onChange={(v) => v && setViewedOn(v)} />}
        {kind === "balance" && <TextField label="Source" value={text} onChange={setText} hint="For example: issuer app, credit report" />}
      </div>
      {(local || serverErrors.length > 0) && <p className="error-text" role="alert">{local ?? serverErrors[0]}</p>}
      <button type="submit" className="btn primary" disabled={busy}>{busy ? "Saving…" : "Add evidence"}</button>
    </form>
  );
}
