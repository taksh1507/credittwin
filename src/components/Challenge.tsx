"use client";

// The opening decision: choose a split first, then see what a late salary does to it.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatDate } from "@/domain/date";
import { formatINR, formatPercent } from "@/domain/money";
import type { Result } from "./api";
import { useStore } from "./state";
import { AllocationBar, cardLabel, Flag, MoneyField, rupees, toneFor, usageText } from "./ui";

type Option = NonNullable<Result["challenge"]>["options"][number];

const isSafe = (o: Option) => o.path.cash.reserveGap === "0" && o.path.minimums.every((m) => m.status !== "late" && m.status !== "unfunded" && m.status !== "unknown");

export function Challenge() {
  const { profile, result, setProfile } = useStore();
  const [choice, setChoice] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const router = useRouter();
  const challenge = result?.challenge;
  if (!profile || !challenge) return null;

  const cards = profile.cards;
  const [concentrate, balance, yours] = challenge.options;
  const total = concentrate.draft.total;
  const shown = [concentrate, balance, ...(choice === "yours" ? [yours] : [])];
  const reserve = profile.reserve;
  const sameUsage = usageText(concentrate.path.snapshot.usage) === usageText(balance.path.snapshot.usage);
  const winners = shown.filter(isSafe);

  const segments = (o: Option) => cards.map((c, i) => ({ id: c.id, label: cardLabel(c), amount: o.draft.byCard[c.id] ?? "0", tone: toneFor(i) }));

  const setCustom = (paise: string) => {
    if (cards.length !== 2 || BigInt(paise) > BigInt(total)) return;
    setProfile((p) => ({ ...p, draft: { ...p.draft, byCard: { [cards[0].id]: (BigInt(total) - BigInt(paise)).toString(), [cards[1].id]: paise } } }));
  };

  const fix = () => {
    const from = choice ? challenge.options.find((o) => o.id === choice)! : concentrate;
    setProfile((p) => ({
      ...p,
      draft: { initiateOn: from.draft.initiateOn, total: from.draft.total, byCard: from.draft.byCard },
      stress: { ...p.stress, delayDays: challenge.delayDays },
    }));
    router.push("/plan?tab=fix");
  };

  return (
    <section className="challenge" aria-labelledby="challenge-title">
      <p className="eyebrow">Your call</p>
      <h2 id="challenge-title">
        {formatINR(total)} for {cards.length} cards.{" "}
        {sameUsage ? `Both choices show ${usageText(concentrate.path.snapshot.usage)} used.` : "Which split is safer?"}
      </h2>
      <p className="lead">
        Salary due {formatDate(challenge.incomeOn)} might arrive on {formatDate(challenge.delayedTo)}. Which option covers every
        minimum without touching the {formatINR(reserve)} reserve?
      </p>

      <fieldset className="options">
        <legend className="sr-only">Choose a payment split</legend>
        {[concentrate, balance].map((o) => (
          <label key={o.id} className={`option ${choice === o.id ? "selected" : ""}`}>
            <input type="radio" name="split" checked={choice === o.id} onChange={() => setChoice(o.id)} />
            <span className="option-title">{o.label}</span>
            <AllocationBar segments={segments(o)} scale={total} caption={o.label} />
          </label>
        ))}
        {cards.length === 2 && (
          <div className={`option ${choice === "yours" ? "selected" : ""}`}>
            <label className="option-title">
              <input type="radio" name="split" checked={choice === "yours"} onChange={() => setChoice("yours")} />
              <span>My own split</span>
            </label>
            {choice === "yours" && (
              <>
                <MoneyField label={`Amount to ${cardLabel(cards[1])}`} value={profile.draft.byCard[cards[1].id] ?? "0"} onChange={(v) => v && setCustom(v)} hint={`The rest goes to ${cardLabel(cards[0])}. Total stays ${formatINR(total)}.`} />
                <AllocationBar segments={segments(yours)} scale={total} caption="Your split" />
              </>
            )}
          </div>
        )}
      </fieldset>

      {!revealed && (
        <div className="actions">
          <button type="button" className="btn primary" disabled={!choice} onClick={() => setRevealed(true)}>
            Delay the salary and reveal
          </button>
          <button type="button" className="btn ghost" onClick={() => setRevealed(true)}>Skip to results</button>
          {!choice && <span className="muted">Pick one first, or skip.</span>}
        </div>
      )}

      {revealed && (
        <div className="reveal" aria-live="polite">
          <p className="verdict">
            {winners.length === shown.length
              ? "With these inputs every option holds up."
              : winners.length === 0
                ? "With these inputs no option is shown to keep both the dues and the reserve."
                : `${winners.map((w) => w.label).join(" and ")} ${winners.length > 1 ? "hold" : "holds"} up.`}
            {choice && <span className="guess"> You chose “{challenge.options.find((o) => o.id === choice)!.label}”.</span>}
          </p>
          <div className="table-wrap">
            <table className="compare-table">
              <caption className="sr-only">Results with salary arriving on {formatDate(challenge.delayedTo)}</caption>
              <thead>
                <tr>
                  <th scope="col">With salary on {formatDate(challenge.delayedTo)}</th>
                  {shown.map((o) => <th scope="col" key={o.id}>{o.label}</th>)}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Combined usage after paying</th>
                  {shown.map((o) => <td key={o.id} className="num">{usageText(o.path.snapshot.usage)}</td>)}
                </tr>
                {cards.map((c, i) => (
                  <tr key={c.id}>
                    <th scope="row">{cardLabel(c)} balance</th>
                    {shown.map((o) => {
                      const state = o.path.snapshot.cards[i];
                      return (
                        <td key={o.id} className="num">
                          {rupees(state.current)}
                          {c.limit && <small className="muted"> {formatPercent(state.current, c.limit)}</small>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {cards.map((c, i) => (
                  <tr key={`min-${c.id}`}>
                    <th scope="row">{cardLabel(c)} minimum after this payment</th>
                    {shown.map((o) => {
                      const m = o.path.minimums[i];
                      const left = m.outstandingAfterDraft;
                      return (
                        <td key={o.id}>
                          {left === null ? <Flag tone="warn">Unknown</Flag> : left === "0" ? <Flag tone="good">Covered</Flag> : <Flag tone="warn">{rupees(left)} still needed{m.dueOn ? ` by ${formatDate(m.dueOn)}` : ""}</Flag>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr>
                  <th scope="row">Cash once minimums are paid</th>
                  {shown.map((o) => (
                    <td key={o.id}>
                      <span className="num big">{rupees(o.path.cash.afterDues)}</span>
                      {o.path.cash.reserveGap === "0" ? <Flag tone="good">Reserve intact</Flag> : <Flag tone="bad">{rupees(o.path.cash.reserveGap)} below reserve</Flag>}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="muted">
            A shortfall here means dipping into the reserve. It is not an unavoidable missed payment while cash stays above ₹0.
          </p>
          <div className="actions">
            <button type="button" className="btn primary" onClick={fix}>Find the smallest fix →</button>
            <button type="button" className="btn ghost" onClick={() => { setRevealed(false); setChoice(null); }}>Replay</button>
          </div>
        </div>
      )}
    </section>
  );
}
