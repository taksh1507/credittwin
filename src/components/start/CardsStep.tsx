"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { formatINR, parseRupees } from "@/domain/money";
import { CardChip } from "@/components/ui/art";
import { DateField, MoneyField, SelectField, TextField } from "@/components/ui/fields";
import { cardRow, type CardRow } from "./form";
import { asPaise, asText, type StepProps } from "./steps";

const title = (c: CardRow) => c.name.trim() || `Card ${c.id}`;

export function CardsStep({ form, patch, asOf }: StepProps) {
  const [selected, setSelected] = useState(form.cards[0]?.id);
  const card = form.cards.find((c) => c.id === selected) ?? form.cards[0];
  const index = form.cards.indexOf(card);
  const update = (change: Partial<CardRow>) => patch({ cards: form.cards.map((c) => (c.id === card.id ? { ...c, ...change } : c)) });
  const free = ["A", "B", "C", "D"].find((id) => !form.cards.some((c) => c.id === id));
  const earlier = form.cards.slice(0, index);
  const shares = earlier.find((c) => c.id === card.sharesWith);

  const add = () => {
    if (!free) return;
    patch({ cards: [...form.cards, cardRow(free)] });
    setSelected(free);
  };
  const remove = () => {
    const rest = form.cards.filter((c) => c.id !== card.id).map((c) => (c.sharesWith === card.id ? { ...c, sharesWith: "" } : c));
    patch({ cards: rest });
    setSelected(rest[0].id);
  };

  return (
    <>
      <div className="cardtiles" role="group" aria-label="Your cards">
        {form.cards.map((c, i) => {
          const owed = parseRupees(c.owed);
          return (
            <button type="button" key={c.id} className={c.id === card.id ? "cardtile sel" : "cardtile"} aria-pressed={c.id === card.id} onClick={() => setSelected(c.id)}>
              <CardChip id={c.id} index={i} />
              <b className="h3 break">{title(c)}</b>
              <small>{owed === null || !c.owed.trim() ? "Add its details" : `${formatINR(owed)} owed`}</small>
            </button>
          );
        })}
      </div>
      <div className="between top">
        <h3>Edit {title(card)}</h3>
        {free && <button type="button" className="link" onClick={add}>Add card <Plus size={16} aria-hidden="true" /></button>}
      </div>
      <fieldset className="bare mt" key={card.id}>
        <legend className="sr-only">{title(card)}</legend>
        <div className="two myfields">
          <TextField label="Name" value={card.name} onChange={(name) => update({ name })} placeholder={`Card ${card.id}`} hint="A nickname. No card numbers." />
          <MoneyField label="Current balance" value={asPaise(card.owed)} onChange={(v) => update({ owed: asText(v) })} />
          {shares ? (
            <TextField label="Credit limit" value={shares.limit} onChange={() => {}} hint={`Shared with ${title(shares)}`} />
          ) : (
            <MoneyField label="Credit limit" value={asPaise(card.limit)} onChange={(v) => update({ limit: asText(v) })} optional />
          )}
          <MoneyField label="Statement bill" value={asPaise(card.bill)} onChange={(v) => update({ bill: asText(v) })} optional hint="Empty means the whole balance." />
          <MoneyField label="Minimum due" value={asPaise(card.minimum)} onChange={(v) => update({ minimum: asText(v) })} />
          <DateField label="Due date" value={card.dueOn} min={asOf} onChange={(dueOn) => update({ dueOn })} />
        </div>
      </fieldset>
      <details className="top" key={`more-${card.id}`} open={!!(card.paid || card.overdue || card.sharesWith)}>
        <summary><span className="link">Already paid some of this bill?</span></summary>
        <div className="two mt myfields">
          <MoneyField label="Already paid on this bill" value={asPaise(card.paid)} onChange={(v) => update({ paid: asText(v) })} optional hint="Your current balance should already reflect it." />
          <MoneyField label="Overdue amount" value={asPaise(card.overdue)} onChange={(v) => update({ overdue: asText(v) })} optional hint="Only if you missed a payment." />
          {earlier.length > 0 && (
            <SelectField
              label="Shares its limit with"
              value={card.sharesWith}
              onChange={(sharesWith) => update({ sharesWith })}
              options={[["", "No other card"], ...earlier.map((c): [string, string] => [c.id, title(c)])]}
            />
          )}
        </div>
        <label className="row checkline">
          <input type="checkbox" checked={card.combined} onChange={(e) => update({ combined: e.target.checked })} />
          The issuer shows one combined balance for the shared cards
        </label>
      </details>
      {form.cards.length > 1 && <button type="button" className="link red" onClick={remove}>Remove {title(card)}</button>}
    </>
  );
}
