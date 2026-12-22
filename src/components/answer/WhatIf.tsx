"use client";

import { addDays, formatDate } from "@/domain/date";
import { useStore } from "../state";
import { MoneyField, rupees } from "../ui";
import { bankAnswer, cardAnswer, isSafe } from "./words";

/** One sentence saying whether the plan still holds under the scenario on screen. */
function Outcome() {
  const { profile, result } = useStore();
  const path = result!.cycle;
  if (isSafe(path)) return <p className="outcome good" role="status">✓ You are still safe.</p>;
  const card = cardAnswer(path, profile!.cards);
  const bank = bankAnswer(path, profile!.reserve);
  const text = card.tone === "bad" ? `You would miss a payment. ${card.note}` : bank.tone === "good" ? card.note : `${bank.answer}. ${bank.note}`;
  return <p className="outcome bad" role="status">✕ {text}</p>;
}

export function LateSalary() {
  const { profile, result, setProfile } = useStore();
  const salary = profile!.events.find((e) => e.id === profile!.stress.salaryEventId);
  if (!salary) return <p>Add your salary in your details to check this.</p>;
  const days = profile!.stress.delayDays;
  const limit = result!.stress.salary?.boundaries.find((b) => b.constraint === "minimum");
  return (
    <>
      <label htmlFor="late" className="slider-label">Salary is <strong>{days === 0 ? "on time" : `${days} days late`}</strong> (arrives {formatDate(addDays(salary.on, days))})</label>
      <input id="late" type="range" min={0} max={30} value={days} onChange={(e) => setProfile((p) => ({ ...p, stress: { ...p.stress, delayDays: Number(e.target.value) } }))} />
      <Outcome />
      {limit && !limit.alreadyFails && limit.lastPass && (
        <p>{limit.firstFail ? `Card minimums are fine up to ${limit.lastPass.value} days late. At ${limit.firstFail.value} days, one is missed.` : `Card minimums are fine even ${limit.lastPass.value} days late.`}</p>
      )}
    </>
  );
}

export function Surprise() {
  const { profile, result, setProfile } = useStore();
  const amount = profile!.stress.emergency.amount;
  const set = (value: string) => setProfile((p) => ({ ...p, stress: { ...p.stress, emergency: { ...p.stress.emergency, amount: value } } }));
  const spare = result!.stress.emergency.spareForReserve;
  return (
    <>
      <p>Suppose an extra expense comes on {formatDate(profile!.stress.emergency.on)}:</p>
      <div className="chips" role="group" aria-label="Surprise expense amount">
        {["0", "200000", "500000", "1000000"].map((v) => (
          <button key={v} type="button" className="chip" aria-pressed={amount === v} onClick={() => set(v)}>{v === "0" ? "None" : rupees(v)}</button>
        ))}
      </div>
      <div className="narrow"><MoneyField label="Or type an amount" value={amount} onChange={(v) => v && set(v)} /></div>
      <Outcome />
      <p>{spare === null ? "Your safety money is already being used, so there is no room for surprises." : `You can handle ${rupees(spare)} more without touching your safety money.`}</p>
    </>
  );
}
