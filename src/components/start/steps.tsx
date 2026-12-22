"use client";

import { useId } from "react";
import { cardRow, moneyRow, type CardRow, type Form, type MoneyRow } from "./form";

interface Props {
  form: Form;
  patch: (change: Partial<Form>) => void;
  asOf: string;
}

function Ask(props: { label: string; help?: string; value: string; onChange: (v: string) => void; money?: boolean; type?: "text" | "date"; min?: string }) {
  const id = useId();
  const input = (
    <input
      id={id}
      type={props.type ?? "text"}
      inputMode={props.money ? "decimal" : undefined}
      autoComplete="off"
      min={props.min}
      value={props.value}
      aria-describedby={props.help ? `${id}-help` : undefined}
      onChange={(e) => props.onChange(e.target.value)}
    />
  );
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      {props.money ? <div className="money-input"><span aria-hidden="true">₹</span>{input}</div> : input}
      {props.help && <small id={`${id}-help`} className="muted">{props.help}</small>}
    </div>
  );
}

export function TodayStep({ form, patch }: Props) {
  return (
    <div className="ask-grid">
      <Ask label="Money in your bank today" money value={form.cash} onChange={(cash) => patch({ cash })} />
      <Ask label="Safety money you never want to touch" help="For emergencies. Leave empty if none." money value={form.reserve} onChange={(reserve) => patch({ reserve })} />
    </div>
  );
}

const KINDS: [MoneyRow["kind"], string][] = [
  ["salary", "💰 Salary"],
  ["other_income", "➕ Other income"],
  ["essential", "🏠 Rent and bills"],
  ["emi", "🏦 Loan EMI"],
  ["other_expense", "🧾 Other expense"],
];

export function MoneyStep({ form, patch, asOf }: Props) {
  const update = (key: string, change: Partial<MoneyRow>) => patch({ money: form.money.map((r) => (r.key === key ? { ...r, ...change } : r)) });
  return (
    <>
      <p className="muted">Fill what applies. Empty rows are ignored.</p>
      {form.money.map((r, i) => (
        <fieldset key={r.key} className="row-card">
          <legend className="sr-only">Row {i + 1}</legend>
          <div className="field">
            <label htmlFor={`kind-${r.key}`}>What is it?</label>
            <select id={`kind-${r.key}`} value={r.kind} onChange={(e) => update(r.key, { kind: e.target.value as MoneyRow["kind"] })}>
              {KINDS.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
            </select>
          </div>
          <Ask label="Amount" money value={r.amount} onChange={(amount) => update(r.key, { amount })} />
          <Ask label="Next date" type="date" min={asOf} value={r.on} onChange={(on) => update(r.key, { on })} />
          <label className="check"><input type="checkbox" checked={r.monthly} onChange={(e) => update(r.key, { monthly: e.target.checked })} /> Also next month</label>
          <button type="button" className="btn ghost small" onClick={() => patch({ money: form.money.filter((x) => x.key !== r.key) })}>Remove</button>
        </fieldset>
      ))}
      <button type="button" className="btn" onClick={() => patch({ money: [...form.money, moneyRow("essential")] })}>+ Add another</button>
    </>
  );
}

export function CardsStep({ form, patch, asOf }: Props) {
  const update = (id: string, change: Partial<CardRow>) => patch({ cards: form.cards.map((c) => (c.id === id ? { ...c, ...change } : c)) });
  const free = ["A", "B", "C", "D"].find((id) => !form.cards.some((c) => c.id === id));
  return (
    <>
      {form.cards.map((c, i) => (
        <fieldset key={c.id} className="card-box">
          <legend>💳 Card {i + 1}</legend>
          <div className="ask-grid">
            <Ask label="Card name" help="Optional, for example HDFC" value={c.name} onChange={(name) => update(c.id, { name })} />
            <Ask label="Total you owe now" money value={c.owed} onChange={(owed) => update(c.id, { owed })} />
            <Ask label="Card limit" help="Shows how much of it you use" money value={c.limit} onChange={(limit) => update(c.id, { limit })} />
            <Ask label="This month's bill" help="Empty means the same as what you owe" money value={c.bill} onChange={(bill) => update(c.id, { bill })} />
            <Ask label="Minimum due" money value={c.minimum} onChange={(minimum) => update(c.id, { minimum })} />
            <Ask label="Due date" type="date" min={asOf} value={c.dueOn} onChange={(dueOn) => update(c.id, { dueOn })} />
            <Ask label="Already late amount" help="Only if you missed a payment" money value={c.overdue} onChange={(overdue) => update(c.id, { overdue })} />
          </div>
          {form.cards.length > 1 && <button type="button" className="btn ghost small" onClick={() => patch({ cards: form.cards.filter((x) => x.id !== c.id) })}>Remove this card</button>}
        </fieldset>
      ))}
      {free && <button type="button" className="btn" onClick={() => patch({ cards: [...form.cards, cardRow(free)] })}>+ Add another card</button>}
    </>
  );
}

export function ChoiceStep({ form, patch }: Props) {
  const option = (mode: Form["mode"], title: string, text: string) => (
    <label className={`big-choice ${form.mode === mode ? "selected" : ""}`}>
      <input type="radio" name="mode" checked={form.mode === mode} onChange={() => patch({ mode })} />
      <span><strong>{title}</strong><small>{text}</small></span>
    </label>
  );
  return (
    <>
      <div className="choices">
        {option("suggest", "✨ Suggest it for me", "The most you can safely pay today")}
        {option("own", "✏️ I have an amount", "Check the amount I have in mind")}
      </div>
      {form.mode === "own" && <Ask label="Amount you want to pay today" money value={form.own} onChange={(own) => patch({ own })} />}
    </>
  );
}
