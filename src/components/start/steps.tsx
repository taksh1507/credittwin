"use client";

import { useState } from "react";
import { Banknote, CreditCard, Home, Landmark, Plus, Receipt } from "lucide-react";
import { formatINR, parseRupees, toRupeeInput } from "@/domain/money";
import { formatDate } from "@/domain/date";
import { Waves } from "@/components/ui/art";
import { DateField, MoneyField, SelectField } from "@/components/ui/fields";
import { plural } from "@/components/ui/format";
import { Notice } from "@/components/ui/ui";
import { moneyRow, type Form, type MoneyRow } from "./form";

export interface StepProps {
  form: Form;
  patch: (change: Partial<Form>) => void;
  asOf: string;
}

/** The questions keep rupee text; money fields speak paise. */
export const asPaise = (text: string) => (text.trim() ? (parseRupees(text)?.toString() ?? null) : null);
export const asText = (paise: string | null) => (paise === null ? "" : toRupeeInput(paise));

export function CashStep({ form, patch }: StepProps) {
  const cash = parseRupees(form.cash);
  const reserve = parseRupees(form.reserve || "0") ?? 0n;
  const left = cash === null ? null : cash - reserve;
  return (
    <>
      <div className="two phoneStack">
        <MoneyField label="Bank balance today" value={asPaise(form.cash)} onChange={(v) => patch({ cash: asText(v) })} />
        <MoneyField label="Emergency reserve" value={asPaise(form.reserve)} onChange={(v) => patch({ reserve: asText(v) })} optional hint="Leave empty if none." />
      </div>
      <div className="box dark top" role="status">
        <Waves />
        <div className="label">Before upcoming bills</div>
        <div className="big mt">{left === null ? "—" : formatINR(left > 0n ? left : 0n)}</div>
        <p className="mt">
          {left === null
            ? "Enter your balance to see what is left after the reserve."
            : left < 0n
              ? `Your reserve is ${formatINR(-left)} more than your balance, so that amount is not yet safe. You can still continue.`
              : `We’ve set aside ${formatINR(reserve)}. Next, we’ll account for your bills before estimating a payment.`}
        </p>
      </div>
    </>
  );
}

const KINDS: [MoneyRow["kind"], string][] = [
  ["salary", "Salary"],
  ["essential", "Rent & bills"],
  ["emi", "Loan EMI"],
  ["other_income", "Other income"],
  ["other_expense", "Other expense"],
];
const kindName = (k: MoneyRow["kind"]) => KINDS.find(([v]) => v === k)![1];
const ICON = { salary: Banknote, other_income: Banknote, essential: Home, emi: Landmark, other_expense: Receipt } as const;
const TONE = { salary: "", other_income: "", essential: "blue", emi: "orange", other_expense: "purple" } as const;
const isIncome = (k: MoneyRow["kind"]) => k === "salary" || k === "other_income";

export function MoneyStep({ form, patch, asOf }: StepProps) {
  const [open, setOpen] = useState<string | null>(null);
  const update = (key: string, change: Partial<MoneyRow>) => patch({ money: form.money.map((r) => (r.key === key ? { ...r, ...change } : r)) });
  const incomes = form.money.filter((r) => isIncome(r.kind) && r.amount.trim() && r.on);
  const add = () => {
    const row = moneyRow("essential");
    patch({ money: [...form.money, row] });
    setOpen(row.key);
  };

  return (
    <>
      <div className="list">
        {form.money.length === 0 && <p>No entries. You can continue without income or bills.</p>}
        {form.money.map((r, i) => {
          const Icon = ICON[r.kind as keyof typeof ICON];
          const amount = parseRupees(r.amount);
          const editing = open === r.key;
          return (
            <div key={r.key}>
              <button type="button" className="eventrow between" aria-expanded={editing} onClick={() => setOpen(editing ? null : r.key)}>
                <span className="row">
                  <span className={`ico ${TONE[r.kind as keyof typeof TONE]}`} aria-hidden="true"><Icon size={20} /></span>
                  <span>
                    <b>{kindName(r.kind)}</b>
                    <small className="block">{r.on ? `${formatDate(r.on, true)}${r.monthly ? " · Monthly" : ""}` : "Add amount and date"}</small>
                  </span>
                </span>
                <b className={isIncome(r.kind) ? "green" : ""}>{amount === null || !r.amount.trim() ? "Add" : `${isIncome(r.kind) ? "+" : "−"}${formatINR(amount)}`}</b>
              </button>
              {editing && (
                <fieldset className="editor">
                  <legend className="sr-only">Entry {i + 1}</legend>
                  <div className="two phoneStack">
                    <SelectField label="Type" value={r.kind} onChange={(v) => update(r.key, { kind: v as MoneyRow["kind"] })} options={KINDS} />
                    <MoneyField label="Amount" value={asPaise(r.amount)} onChange={(v) => update(r.key, { amount: asText(v) })} optional />
                    <DateField label="Next date" value={r.on} min={asOf} onChange={(on) => update(r.key, { on })} />
                  </div>
                  <label className="row checkline"><input type="checkbox" checked={r.monthly} onChange={(e) => update(r.key, { monthly: e.target.checked })} /> Repeats next month</label>
                  <div className="between">
                    <button type="button" className="link red" onClick={() => patch({ money: form.money.filter((x) => x.key !== r.key) })}>Remove entry</button>
                    <button type="button" className="btn out mini" onClick={() => setOpen(null)}>Done</button>
                  </div>
                </fieldset>
              )}
            </div>
          );
        })}
      </div>
      <div className="top"><button type="button" className="btn out mini full" onClick={add}>Add an entry <Plus size={16} aria-hidden="true" /></button></div>
      {incomes.length > 1 && (
        <div className="top">
          <SelectField
            label="Which income could arrive late?"
            value={incomes.some((r) => r.key === form.delayedKey) ? form.delayedKey : (incomes.find((r) => r.kind === "salary") ?? incomes[0]).key}
            onChange={(delayedKey) => patch({ delayedKey })}
            options={incomes.map((r) => [r.key, `${kindName(r.kind)} · ${formatDate(r.on)}`])}
          />
        </div>
      )}
    </>
  );
}

export function ChoiceStep({ form, patch, asOf, onEditCards }: StepProps & { onEditCards: () => void }) {
  const owed = form.cards.reduce((a, c) => a + (parseRupees(c.owed || "0") ?? 0n), 0n);
  const wanted = parseRupees(form.own || "0") ?? 0n;
  const reserve = parseRupees(form.reserve || "0") ?? 0n;
  const option = (mode: Form["mode"], title: string, text: string) => (
    <label className={`choice ${form.mode === mode ? "sel" : ""}`}>
      <input type="radio" name="mode" checked={form.mode === mode} onChange={() => patch({ mode })} />
      <span className="radio" aria-hidden="true" />
      <span>
        <b className="h3">{title}</b>
        <p>{text}</p>
      </span>
    </label>
  );
  return (
    <div className="stack">
      <fieldset className="stack bare">
        <legend className="sr-only">How should the payment be chosen?</legend>
        {option("suggest", "Suggest an amount", `Estimate a payment after bills and your ${formatINR(reserve)} reserve.`)}
        {option("own", "Try my own amount", "Check a budget you already have in mind.")}
      </fieldset>
      {form.mode === "own" && (
        <div>
          <MoneyField label="Amount you want to pay" value={asPaise(form.own)} onChange={(v) => patch({ own: asText(v) })} />
          {wanted > owed && (
            <div className="top stack gap">
              <Notice tone="warn">That is more than you owe on your cards ({formatINR(owed)}).</Notice>
              <button type="button" className="btn out mini" onClick={() => patch({ own: toRupeeInput(owed) })}>Use {formatINR(owed)}</button>
            </div>
          )}
        </div>
      )}
      <DateField label="Day you would pay" value={form.payOn || asOf} min={asOf} onChange={(v) => patch({ payOn: v === asOf ? "" : v })} />
      <div className="line">
        <div className="between item">
          <div className="row">
            <div className="ico" aria-hidden="true"><CreditCard size={20} /></div>
            <div>
              <b>{plural(form.cards.length, "card")}</b>
              <small>{formatINR(owed)} owed across {form.cards.length === 1 ? "it" : "your cards"}</small>
            </div>
          </div>
          <button type="button" className="link" onClick={onEditCards}>Edit</button>
        </div>
      </div>
    </div>
  );
}
