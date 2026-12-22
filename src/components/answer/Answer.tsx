"use client";

import Link from "next/link";
import { formatDate } from "@/domain/date";
import { sampleProfile } from "@/domain/sample";
import { useStore } from "../state";
import { Check, Loading, rupees } from "../ui";
import { Questions } from "./Questions";
import { Save } from "./Save";
import { bankAnswer, cardAnswer, isSafe, laterPayments, paymentText, unknown, usageAfter, usageNow } from "./words";

export function Answer() {
  const { profile, result, current, setProfile } = useStore();
  if (!profile || !result) return <Loading />;
  const path = result.cycle;
  const cards = profile.cards;
  const safe = isSafe(path);
  const unsure = unknown(path);
  const today = result.candidate.payments.filter((p) => p.kind === "draft");
  const suggestion = result.suggestion;
  const different = cards.some((c) => (suggestion.draft.byCard[c.id] ?? "0") !== (profile.draft.byCard[c.id] ?? "0"));
  const { delayDays, emergency } = profile.stress;
  const whatIf = [delayDays > 0 ? `salary ${delayDays} days late` : "", emergency.amount !== "0" ? `${rupees(emergency.amount)} surprise expense` : ""].filter(Boolean).join(" and ");
  const later = laterPayments(result, profile.draft.initiateOn);
  const bank = bankAnswer(path, profile.reserve);
  const card = cardAnswer(path, cards);
  const used = Number.parseInt(usageAfter(path), 10);
  const until = [later.at(-1)?.on ?? "", path.cash.afterDuesOn].sort()[1];
  const calendar = path.rows.filter((r) => r.type !== "opening" && r.date <= until);

  return (
    <div className="answer">
      {profile.displayName === sampleProfile().displayName && (
        <div className="banner warn">
          <span>This is an example with made-up figures.</span>
          <Link href="/start" className="btn small">Use my own details</Link>
        </div>
      )}
      {whatIf && (
        <div className="banner warn" role="status">
          <span>You are looking at a &quot;what if&quot;: {whatIf}.</span>
          <button type="button" className="btn small" onClick={() => setProfile((p) => ({ ...p, stress: { ...p.stress, delayDays: 0, emergency: { ...p.stress.emergency, amount: "0" } } }))}>Back to normal</button>
        </div>
      )}

      <section className={`verdict ${unsure ? "warn" : safe ? "good" : "bad"} ${current ? "" : "stale"}`} aria-label="Our advice">
        <p className="verdict-label">{safe ? "✓ Our advice: this keeps you safe" : unsure ? "! We need a bit more information" : "✕ Careful: this is not safe"}</p>
        <h1>{today.length ? `Pay ${paymentText(today, cards)} today` : "Do not pay anything extra today"}</h1>
        {later.map((d) => <p key={d.on} className="lead">Then pay {paymentText(d.payments, cards)} on <strong>{d.day}</strong>.</p>)}
        {!safe && different && suggestion.safe && (
          <button type="button" className="btn primary big-btn" onClick={() => setProfile((p) => ({ ...p, draft: suggestion.draft }))}>Use the safe amount instead</button>
        )}
        {!safe && !suggestion.safe && !unsure && <p className="lead">No payment plan keeps you safe with these figures. Call your card company before the due date and ask for help.</p>}
        <Link href="/start?edit=1" className="link">Change my details</Link>
      </section>

      <div className={`checks ${current ? "" : "stale"}`}>
        <Check tone={card.tone} question="Will I miss a card payment?" answer={card.answer} note={card.note} />
        <Check tone={bank.tone} question="Will my bank run short?" answer={bank.answer} note={bank.note} />
        <Check tone={Number.isNaN(used) || used > 30 ? "warn" : "good"} question="How much of my card limit is used?" answer={Number.isNaN(used) ? "Add your card limit" : `${usageNow(result)} → ${usageAfter(path)}`} note={Number.isNaN(used) ? undefined : "Now, and after these payments. Lower is generally better."}>
          {!Number.isNaN(used) && <div className="meter" aria-hidden="true"><span style={{ width: `${Math.min(used, 100)}%` }} /></div>}
        </Check>
      </div>

      <section className={`panel ${current ? "" : "stale"}`}>
        <h2>📅 What happens next</h2>
        <ol className="calendar">
          {calendar.map((r) => (
            <li key={r.id} className={r.negative ? "bad" : r.belowReserve ? "warn" : ""}>
              <span className="when">{formatDate(r.date)}</span>
              <span className="what">{r.type === "income" ? "💰" : r.type === "payment" ? "💳" : "🧾"} {r.label}</span>
              <span className={`num amount ${r.type === "income" ? "in" : ""}`}>{r.type === "income" ? "+" : "−"}{rupees(r.delta.replace("-", ""))}</span>
              <span className="num left">{rupees(r.balance)} left</span>
            </li>
          ))}
        </ol>
      </section>

      <Questions />
      <Save />
      <p className="muted">We cannot promise any change to your credit score. Paying on time and using less of your limit generally help.</p>
    </div>
  );
}
