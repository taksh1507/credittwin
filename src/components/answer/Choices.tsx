"use client";

import { useState } from "react";
import { formatDate } from "@/domain/date";
import { formatPercent } from "@/domain/money";
import { useStore } from "../state";
import { cardLabel, MoneyField, rupees, TextField, usageText } from "../ui";
import { cardAnswer, nameOf, paymentText } from "./words";

export function PayNowOrLater() {
  const { profile, result, setProfile } = useStore();
  const t = result!.timing;
  const relevant = t.references.find((r) => r.on === t.relevant);
  return (
    <>
      <div className="narrow">
        <TextField label="Is a lender checking your credit report soon? Pick the date" type="date" value={profile!.reviewOn ?? ""} onChange={(v) => setProfile((p) => ({ ...p, reviewOn: v || null }))} />
      </div>
      <p className="outcome">{t.headline}</p>
      {t.reasons[0] && <p>{t.reasons[0]}</p>}
      {relevant && relevant.early.status === "ok" && (
        <div className="versus">
          <div><h4>If you pay now</h4><p className="big num">{usageText(relevant.early)}</p><small>limit used on your report</small></div>
          <div><h4>If you wait</h4><p className="big num">{usageText(relevant.wait)}</p><small>limit used on your report</small></div>
        </div>
      )}
      <p className="muted">Report dates are estimates. Your bank may update later.</p>
    </>
  );
}

const GOAL_TEXT: Record<string, string> = {
  met_already: "✓ You are already there.",
  met_at_risk: "! You are there, but your money is not safe yet.",
  feasible: "✓ Yes, you can reach it.",
  not_by_date: "! Not by that date.",
  at_risk: "✕ Not safe with your current money.",
  infeasible: "✕ Not possible with the money you have this month.",
  missed_cutoff: "✕ Too late for that date.",
  blocked: "Add your card limit and minimum due to use this.",
};

export function Goal() {
  const { profile, result, setProfile } = useStore();
  const t = result!.target;
  const target = profile!.target;
  const percent = target ? target.usageBps / 100 : 30;
  const nextDue = profile!.cards.map((c) => c.dueOn).filter((d): d is string => !!d && d >= profile!.asOf).sort()[0];
  const date = target?.postedBy ?? nextDue ?? profile!.asOf;
  const set = (usageBps: number, postedBy: string) => setProfile((p) => ({ ...p, target: { usageBps, postedBy } }));
  return (
    <>
      <label htmlFor="goal" className="slider-label">I want to use only <strong>{percent}%</strong> of my card limit</label>
      <input id="goal" type="range" min={0} max={90} step={5} value={percent} onChange={(e) => set(Number(e.target.value) * 100, date)} />
      <div className="narrow"><TextField label="By which date?" type="date" value={date} onChange={(v) => v && v >= profile!.asOf && set(percent * 100, v)} /></div>
      {!target ? (
        <button type="button" className="btn primary" onClick={() => set(percent * 100, date)}>Check this goal</button>
      ) : (
        <>
          <p className="outcome" role="status">{GOAL_TEXT[t.status]}</p>
          {!["blocked", "no_target", "met_already", "met_at_risk"].includes(t.status) && (
            <p>You need to pay <strong>{rupees(t.required)}</strong>.{t.gap !== "0" ? ` You are short by ${rupees(t.gap)}.` : ""}</p>
          )}
          {t.schedule.length > 0 && (
            <ul className="plain-list">{t.schedule.map((p) => <li key={p.id}>{formatDate(p.initiateOn)}: pay {paymentText([p], profile!.cards)}</li>)}</ul>
          )}
        </>
      )}
    </>
  );
}

export function OwnSplit() {
  const { profile, result, setProfile } = useStore();
  const cards = profile!.cards;
  const { candidate, repair, challenge } = result!;
  const [original] = useState(profile!.draft);
  const byCard = profile!.draft.byCard;
  const set = (id: string, value: string) =>
    setProfile((p) => {
      if (BigInt(value) > BigInt(p.cards.find((c) => c.id === id)!.current)) return p;
      const next = { ...p.draft.byCard, [id]: value };
      const total = Object.values(next).reduce((a, v) => a + BigInt(v), 0n).toString();
      return { ...p, draft: { ...p.draft, byCard: next, total } };
    });
  const card = cardAnswer(candidate, cards);
  const changed = cards.some((c) => (original.byCard[c.id] ?? "0") !== (byCard[c.id] ?? "0"));

  return (
    <>
      <p>Change how much goes to each card <strong>today</strong>. We check it as you type.</p>
      <div className="ask-grid">
        {cards.map((c) => <MoneyField key={c.id} label={`Pay ${cardLabel(c)} today`} value={byCard[c.id] ?? "0"} onChange={(v) => v && set(c.id, v)} />)}
      </div>
      <div className="dues" role="status" aria-label="Minimum still due after today">
        {candidate.minimums.map((m) => (
          <div key={m.cardId} className={m.outstandingAfterDraft === "0" ? "ok" : "short"}>
            <span>{nameOf(cards, m.cardId)} minimum still due</span>
            <strong className="num">{rupees(m.outstandingAfterDraft)}</strong>
            <small>{m.outstandingAfterDraft === "0" ? "Covered by today's payment" : m.dueOn ? `pay by ${formatDate(m.dueOn)}` : "Due date unknown"}</small>
          </div>
        ))}
      </div>
      <p className={`outcome ${card.tone === "good" ? "good" : "bad"}`}>
        Total today {rupees(profile!.draft.total)}. {card.tone === "good" ? "No minimum will be missed." : card.note}
      </p>
      {repair.proposed && repair.status !== "not_needed" && (
        <div className="fix">
          <p>
            {repair.status === "fix"
              ? `Fix: ${repair.transfers.map((x) => `move ${rupees(x.amount)} from ${nameOf(cards, x.from)} to ${nameOf(cards, x.to)}`).join(", ")}.`
              : `Fix: pay ${rupees(repair.proposed.total)} instead of ${rupees(profile!.draft.total)}.`}
          </p>
          <button type="button" className="btn primary" onClick={() => setProfile((p) => ({ ...p, draft: repair.proposed! }))}>Fix it for me</button>
        </div>
      )}
      {changed && <button type="button" className="btn small" onClick={() => setProfile((p) => ({ ...p, draft: original }))}>Undo my changes</button>}
      {challenge && (
        <>
          <h4>Why the split matters: same money, salary {challenge.delayDays} days late</h4>
          <div className="versus">
            {challenge.options.slice(0, 2).map((o) => {
              const answer = cardAnswer(o.path, cards);
              const good = answer.tone === "good" && o.path.cash.reserveGap === "0";
              const usage = o.path.snapshot.usage;
              return (
                <div key={o.id} role="group" aria-label={o.label}>
                  <h4>{o.label}</h4>
                  <p>{paymentText(o.path.payments.filter((p) => p.kind === "draft"), cards)}</p>
                  <p className={`outcome ${good ? "good" : "bad"}`}>{answer.tone !== "good" ? "✕ A payment is missed or unpaid" : good ? "✓ Safe" : "✕ Uses safety money"}</p>
                  <small>
                    Still to pay after today: {rupees(o.path.minimums.reduce((a, m) => a + BigInt(m.outstandingAfterDraft ?? "0"), 0n).toString())}.
                    Limit used: {usage.status === "ok" ? formatPercent(usage.balance!, usage.limit!) : "—"}
                  </small>
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
