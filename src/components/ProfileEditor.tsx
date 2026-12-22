"use client";

// Edits a local copy, validates it on the server, and only then replaces the working inputs.
import { useState } from "react";
import { sampleProfile } from "@/domain/sample";
import type { WireProfile } from "@/domain/schema";
import { api, RequestError } from "./api";
import { CardFields } from "./CardFields";
import { useStore } from "./state";
import { MoneyField, TextField } from "./ui";

const KINDS = [
  ["salary", "Salary"],
  ["other_income", "Other income"],
  ["essential", "Essential expenses"],
  ["emi", "Loan EMI"],
  ["other_expense", "Other expense"],
] as const;

/** Keep the draft total and stress links consistent with the edited cards and events. */
function reconcile(p: WireProfile): WireProfile {
  const byCard = Object.fromEntries(p.cards.map((c) => [c.id, p.draft.byCard[c.id] ?? "0"]));
  const total = Object.values(byCard).reduce((a, v) => a + BigInt(v), 0n).toString();
  const salary = p.events.some((e) => e.id === p.stress.salaryEventId)
    ? p.stress.salaryEventId
    : (p.events.find((e) => e.kind === "salary")?.id ?? null);
  return {
    ...p,
    draft: { initiateOn: p.draft.initiateOn < p.asOf ? p.asOf : p.draft.initiateOn, total, byCard },
    stress: { ...p.stress, salaryEventId: salary },
    target: p.target && p.target.postedBy < p.asOf ? { ...p.target, postedBy: p.asOf } : p.target,
  };
}

export function ProfileEditor({ onDone }: { onDone: () => void }) {
  const { profile, setProfile, restart } = useStore();
  const [form, setForm] = useState<WireProfile>(() => structuredClone(profile!));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<"blank_draft" | "reset_draft" | null>(null);

  const patch = (change: Partial<WireProfile>) => setForm((f) => ({ ...f, ...change }));
  const err = (path: string) => errors[`profile.${path}`];
  const nextId = (prefix: string, used: string[]) => {
    let n = 1;
    while (used.includes(`${prefix}${n}`)) n++;
    return `${prefix}${n}`;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = reconcile(form);
    setBusy(true);
    setMessage(null);
    try {
      await api.simulate(next);
      setProfile(() => next);
      onDone();
    } catch (error) {
      const failure = error as RequestError;
      setErrors(failure.fields ?? {});
      setMessage(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <fieldset className="form-section">
        <legend>Basics</legend>
        <div className="form-grid">
          <TextField label="Name for this profile" value={form.displayName} onChange={(v) => patch({ displayName: v })} error={err("displayName")} />
          <TextField label="Today's date in this scenario" type="date" value={form.asOf} onChange={(v) => v && patch({ asOf: v })} error={err("asOf")} />
          <MoneyField label="Cash in the bank today" value={form.openingCash} onChange={(v) => v && patch({ openingCash: v })} />
          <MoneyField label="Reserve to keep" value={form.reserve} onChange={(v) => v && patch({ reserve: v })} />
          <TextField label="Posting lag (days)" type="number" min={0} max={14} value={String(form.postingLagDays)} onChange={(v) => patch({ postingLagDays: Number(v) })} error={err("postingLagDays")} />
          <div className="field">
            <label htmlFor="basis">What the issuer reports</label>
            <select id="basis" value={form.balanceBasis} onChange={(e) => patch({ balanceBasis: e.target.value as WireProfile["balanceBasis"] })}>
              <option value="posted_by_reference_date">Balance posted by the reference date</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>
        </div>
      </fieldset>

      <fieldset className="form-section">
        <legend>Cards</legend>
        {form.cards.map((card, i) => (
          <CardFields
            key={card.id}
            card={card}
            error={(field) => err(`cards.${i}.${field}`) ?? (field === "current" ? err(`draft.byCard.${card.id}`) : undefined)}
            onChange={(next) => patch({ cards: form.cards.map((c) => (c.id === card.id ? next : c)) })}
            onRemove={form.cards.length > 1 ? () => patch({ cards: form.cards.filter((c) => c.id !== card.id) }) : undefined}
          />
        ))}
        {form.cards.length < 4 && (
          <button
            type="button"
            className="btn small"
            onClick={() => {
              const id = ["A", "B", "C", "D"].find((x) => !form.cards.some((c) => c.id === x))!;
              patch({ cards: [...form.cards, { id, limitGroup: id.toLowerCase(), limit: null, current: "0", statementDue: null, minimumDue: null, overdue: "0", dueOn: null, lastReportedOn: null, reportedBalance: null }] });
            }}
          >
            Add a card
          </button>
        )}
      </fieldset>

      <fieldset className="form-section">
        <legend>Income, expenses and EMIs</legend>
        {form.events.length === 0 && <p className="muted">No events yet. Add income and expenses to build the cash forecast.</p>}
        {form.events.map((event, i) => {
          const update = (change: Partial<WireProfile["events"][number]>) => patch({ events: form.events.map((x) => (x.id === event.id ? { ...x, ...change } : x)) });
          return (
            <div key={event.id} className="event-row">
              <div className="field">
                <label htmlFor={`kind-${event.id}`}>Type</label>
                <select id={`kind-${event.id}`} value={event.kind} onChange={(e) => update({ kind: e.target.value as typeof event.kind })}>
                  {KINDS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select>
              </div>
              <TextField label="Date" type="date" value={event.on} onChange={(v) => v && update({ on: v })} error={err(`events.${i}.on`)} />
              <MoneyField label="Amount" value={event.amount} onChange={(v) => v && update({ amount: v })} />
              <button type="button" className="btn ghost small" aria-label={`Remove ${event.kind} on ${event.on}`} onClick={() => patch({ events: form.events.filter((x) => x.id !== event.id) })}>Remove</button>
            </div>
          );
        })}
        <div className="actions">
          <button type="button" className="btn small" onClick={() => patch({ events: [...form.events, { id: nextId("event-", form.events.map((x) => x.id)), kind: "essential", on: form.asOf, amount: "0" }] })}>Add an event</button>
          {form.events.some((e) => e.kind === "emi") && (
            <button type="button" className="btn ghost small" onClick={() => patch({ events: form.events.filter((e) => e.kind !== "emi") })}>Remove the loan</button>
          )}
        </div>
      </fieldset>

      <fieldset className="form-section">
        <legend>Credit score (optional)</legend>
        {form.score ? (
          <div className="form-grid">
            <TextField label="Score (300–900)" type="number" value={String(form.score.value)} onChange={(v) => patch({ score: { ...form.score!, value: Number(v) } })} error={err("score.value")} />
            <TextField label="Bureau" value={form.score.bureau} onChange={(v) => patch({ score: { ...form.score!, bureau: v } })} error={err("score.bureau")} />
            <TextField label="Observed on" type="date" value={form.score.observedOn} onChange={(v) => v && patch({ score: { ...form.score!, observedOn: v } })} />
            <button type="button" className="btn ghost small" onClick={() => patch({ score: null })}>Remove score</button>
          </div>
        ) : (
          <button type="button" className="btn small" onClick={() => patch({ score: { value: 700, bureau: "CIBIL", observedOn: form.asOf } })}>Add a score I have seen</button>
        )}
      </fieldset>

      {message && (
        <div className="banner bad" role="alert">
          <span>{message}</span>
          <ul>{Object.entries(errors).map(([k, v]) => <li key={k}>{k.replace("profile.", "")}: {v}</li>)}</ul>
        </div>
      )}

      <div className="form-actions">
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "Checking…" : "Save changes"}</button>
        {confirming ? (
          <span className="confirm">
            Replace these inputs? Saved plans stay.
            <button type="button" className="btn danger small" onClick={async () => { await restart(confirming); onDone(); }}>Yes, replace</button>
            <button type="button" className="btn ghost small" onClick={() => setConfirming(null)}>Keep editing</button>
          </span>
        ) : (
          <>
            <button type="button" className="btn ghost" onClick={() => setConfirming("blank_draft")}>Start blank</button>
            <button type="button" className="btn ghost" onClick={() => setConfirming("reset_draft")}>Restore {sampleProfile().displayName} sample</button>
          </>
        )}
      </div>
    </form>
  );
}
