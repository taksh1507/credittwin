"use client";

import { useState } from "react";
import { formatDate } from "@/domain/date";
import { formatINR } from "@/domain/money";
import { useStore } from "../state";
import { AllocationBar, cardLabel, Flag, MoneyField, rupees, toneFor, usageText } from "../ui";

export function RepairTab() {
  const { profile, result, current, setProfile } = useStore();
  const [original, setOriginal] = useState<Record<string, string> | null>(null);
  const [preview, setPreview] = useState(false);
  if (!profile || !result) return null;
  const cards = profile.cards;
  const { repair, candidate } = result;
  const two = cards.length === 2;
  const total = BigInt(profile.draft.total);
  const toB = two ? BigInt(profile.draft.byCard[cards[1].id] ?? "0") : 0n;
  const baseline = original ?? profile.draft.byCard;
  const sliderMax = Number(total / 100n);
  const sliderValue = Number(toB / 100n);
  const sliderText = formatINR(toB);
  const changed = original !== null && cards.some((c) => (original[c.id] ?? "0") !== (profile.draft.byCard[c.id] ?? "0"));

  const move = (next: bigint) => {
    const max = [total, BigInt(cards[1].current)].reduce((a, b) => (b < a ? b : a));
    const min = total - BigInt(cards[0].current) > 0n ? total - BigInt(cards[0].current) : 0n;
    const value = next < min ? min : next > max ? max : next;
    setOriginal((o) => o ?? profile.draft.byCard);
    setPreview(false);
    setProfile((p) => ({ ...p, draft: { ...p.draft, byCard: { [cards[0].id]: (total - value).toString(), [cards[1].id]: value.toString() } } }));
  };

  const apply = () => {
    setOriginal((o) => o ?? profile.draft.byCard);
    setPreview(false);
    setProfile((p) => ({ ...p, draft: repair.proposed! }));
  };

  const bar = (byCard: Record<string, string>, caption: string, scale: string) => (
    <AllocationBar caption={caption} scale={scale} segments={cards.map((c, i) => ({ id: c.id, label: cardLabel(c), amount: byCard[c.id] ?? "0", tone: toneFor(i) }))} />
  );

  return (
    <div className="stack">
      <section className="panel">
        <h2>Move money between cards</h2>
        <p className="muted">The total stays {rupees(profile.draft.total)}. Only the split changes.</p>
        {two && total > 0n ? (
          <>
            <label htmlFor="move" className="slider-label">
              Amount to {cardLabel(cards[1])}: <strong className="num">{formatINR(toB)}</strong>
            </label>
            <input id="move" type="range" min={0} max={sliderMax} step={1} value={sliderValue} onChange={(e) => move(BigInt(e.target.value) * 100n)} aria-valuetext={sliderText} />
            <div className="stepper">
              <button type="button" className="btn small" aria-label={`Move ₹1 back to ${cardLabel(cards[0])}`} onClick={() => move(toB - 100n)}>− ₹1</button>
              <MoneyField label={`To ${cardLabel(cards[0])}`} value={(total - toB).toString()} onChange={(v) => v && move(total - BigInt(v))} />
              <MoneyField label={`To ${cardLabel(cards[1])}`} value={toB.toString()} onChange={(v) => v && move(BigInt(v))} />
              <button type="button" className="btn small" aria-label={`Move ₹1 more to ${cardLabel(cards[1])}`} onClick={() => move(toB + 100n)}>+ ₹1</button>
            </div>
          </>
        ) : (
          <p>{total === 0n ? "The proposal is ₹0. Add a payment in the goal or card details first." : "Manual moving is available with exactly two cards."}</p>
        )}

        <div className={`live-result ${current ? "" : "stale"}`} role="status" aria-label="Outstanding minimums">
          {cards.map((c, i) => {
            const m = candidate.minimums[i];
            return (
              <div key={c.id} className={m.outstandingAfterDraft === "0" ? "ok" : "short"}>
                <span>{cardLabel(c)} minimum still due</span>
                <strong className="num">{rupees(m.outstandingAfterDraft)}</strong>
                <small>{m.outstandingAfterDraft === "0" ? "Covered once posted" : m.dueOn ? `by ${formatDate(m.dueOn)}` : "Due date unknown"}</small>
              </div>
            );
          })}
          <div className={candidate.cash.reserveGap === "0" ? "ok" : "short"}>
            <span>Gap to reserve</span>
            <strong className="num">{rupees(candidate.cash.reserveGap)}</strong>
            <small>Lowest cash {rupees(candidate.cash.lowest)}</small>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="smallest">
        <h2 id="smallest">Smallest correction</h2>
        {repair.status === "not_needed" || repair.status === "unavailable" ? (
          <>
            {repair.explanation.map((e) => <p key={e}>{e}</p>)}
            {repair.status === "not_needed" && changed && <Flag tone="good">Your adjusted split passes</Flag>}
          </>
        ) : !preview ? (
          <>
            <p>Your current split does not pass. Find the least money that has to move.</p>
            <button type="button" className="btn primary" disabled={!current} onClick={() => setPreview(true)}>Find smallest change</button>
          </>
        ) : (
          <div className="preview">
            {repair.status === "impossible" ? (
              <Flag tone="bad">No correction can meet every constraint</Flag>
            ) : (
              <>
                <p className="headline">
                  {repair.status === "fix"
                    ? `Move ${repair.transfers.map((t) => `${formatINR(t.amount)} from Card ${t.from} to Card ${t.to}`).join(" and ")}`
                    : `A different total is needed: ${rupees(repair.proposed!.total)} instead of ${rupees(repair.original.total)}`}
                </p>
                <div className="bars">
                  <div><h3>Now</h3>{bar(repair.original.byCard, "Current split", repair.original.total)}</div>
                  <div><h3>Proposed</h3>{bar(repair.proposed!.byCard, "Corrected split", repair.original.total)}</div>
                </div>
              </>
            )}
            <ul className="plain-list">{repair.explanation.map((e) => <li key={e}>{e}</li>)}</ul>
            {repair.result && (
              <p>
                Result: every minimum covered on time, reserve intact, usage {usageText(repair.result.snapshot.usage)} when it posts.{" "}
                {rupees(repair.result.final.unpaidBilled)} of the bill stays unpaid after this payment alone.
              </p>
            )}
            <div className="actions">
              {repair.proposed && <button type="button" className="btn primary" disabled={!current} onClick={apply}>Apply to draft</button>}
              <button type="button" className="btn ghost" onClick={() => setPreview(false)}>Cancel</button>
            </div>
          </div>
        )}
      </section>

      {changed && (
        <section className="panel">
          <h2>Your original split</h2>
          {bar(baseline, "Original split", profile.draft.total)}
          <button
            type="button"
            className="btn ghost small"
            onClick={() => {
              setProfile((p) => ({ ...p, draft: { ...p.draft, byCard: original!, total: Object.values(original!).reduce((a, v) => a + BigInt(v), 0n).toString() } }));
              setOriginal(null);
              setPreview(false);
            }}
          >
            Restore original
          </button>
        </section>
      )}
    </div>
  );
}
