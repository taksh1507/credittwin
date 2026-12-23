"use client";

// Fictional records derived from the saved plan, for the sample only. Nothing here is typed by the visitor.
import { addDays, formatDate } from "@/domain/date";
import { cardStateAt } from "@/domain/ledger";
import { formatINR } from "@/domain/money";
import { referenceFor, referencesBetween } from "@/domain/timing";
import type { PlanDetail } from "@/client/api";
import { labelOf } from "@/components/ui/format";

type Send = (observations: Record<string, unknown>[]) => Promise<boolean>;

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
    const paid = actions.filter((a) => a.cardId === cardId && a.postOn <= reference).map((a) => ({ ...a, amount: BigInt(a.amount) }));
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
      label: `${labelOf(cards, first.id)} reports ${formatINR(predicted(first.id))} as of ${formatDate(reference)}`,
      records: [balance(first, predicted(first.id), reference, addDays(reference, 5))],
    },
  ];
  if (second.lastReportedOn && second.reportedBalance !== null) {
    for (const viewed of [addDays(reference, 5), addDays(processed, 2)])
      out.push({
        label: `${labelOf(cards, second.id)} still shows ${formatDate(second.lastReportedOn)}, viewed ${formatDate(viewed)}`,
        records: [balance(second, second.reportedBalance, second.lastReportedOn, viewed)],
      });
  }
  const mismatch = predicted(second.id) + 150000n;
  out.push({
    label: `${labelOf(cards, second.id)} reports ${formatINR(mismatch)} as of ${formatDate(reference)}`,
    records: [balance(second, mismatch, reference, addDays(processed, 2))],
  });
  return out;
}

export function SampleEvidence({ plan, send, busy }: { plan: PlanDetail; send: Send; busy: boolean }) {
  const list = samples(plan);
  if (!list.length) return <p className="mt">Sample records are available for plans with a payment on the starting date.</p>;
  return (
    <div>
      {list.map((s) => (
        <div className="between item" key={s.label}>
          <span className="sm">{s.label}</span>
          <button type="button" className="btn out mini" disabled={busy} onClick={() => send(s.records)} aria-label={`Add sample: ${s.label}`}>Add</button>
        </div>
      ))}
    </div>
  );
}
