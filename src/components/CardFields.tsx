"use client";

import type { WireProfile } from "@/domain/schema";
import { cardLabel, MoneyField, TextField } from "./ui";

type Card = WireProfile["cards"][number];

export function CardFields({ card, error, onChange, onRemove }: {
  card: Card;
  error: (field: string) => string | undefined;
  onChange: (card: Card) => void;
  onRemove?: () => void;
}) {
  const set = (change: Partial<Card>) => onChange({ ...card, ...change });
  return (
    <div className="card-fields" role="group" aria-label={cardLabel(card)}>
      <div className="card-fields-head">
        <h3>{cardLabel(card)}</h3>
        {onRemove && <button type="button" className="btn ghost small" onClick={onRemove}>Remove {cardLabel(card)}</button>}
      </div>
      <div className="form-grid">
        <MoneyField label="Current balance" value={card.current} onChange={(v) => v && set({ current: v })} error={error("current")} />
        <MoneyField label="Credit limit" optional value={card.limit} onChange={(v) => set({ limit: v })} error={error("limit")} />
        <MoneyField label="Bill remaining" optional value={card.statementDue} onChange={(v) => set({ statementDue: v })} error={error("statementDue")} />
        <MoneyField label="Minimum due" optional value={card.minimumDue} onChange={(v) => set({ minimumDue: v })} error={error("minimumDue")} />
        <MoneyField label="Already overdue" value={card.overdue ?? "0"} onChange={(v) => v && set({ overdue: v })} error={error("overdue")} />
        <TextField label="Due date" type="date" value={card.dueOn ?? ""} onChange={(v) => set({ dueOn: v || null })} error={error("dueOn")} />
        <TextField label="Last reported on" type="date" value={card.lastReportedOn ?? ""} onChange={(v) => set({ lastReportedOn: v || null })} />
        <MoneyField label="Last reported balance" optional value={card.reportedBalance} onChange={(v) => set({ reportedBalance: v })} />
        <TextField label="Limit group" value={card.limitGroup} onChange={(v) => set({ limitGroup: v.replace(/[^A-Za-z0-9_-]/g, "") || card.limitGroup })} hint="Use the same name on cards that share one limit" />
      </div>
      <label className="check">
        <input type="checkbox" checked={card.balanceIncludesShared ?? false} onChange={(e) => set({ balanceIncludesShared: e.target.checked })} />
        The issuer shows one combined balance across the shared limit
      </label>
    </div>
  );
}
