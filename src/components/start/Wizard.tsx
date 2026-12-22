"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, RequestError } from "../api";
import { useStore } from "../state";
import { Loading } from "../ui";
import { emptyForm, fromProfile, problems, today, toProfile, type Form } from "./form";
import { CardsStep, ChoiceStep, MoneyStep, TodayStep } from "./steps";

const STEPS = [
  ["Your money today", "What do you have right now?"],
  ["Money in and out", "What comes in and goes out before your card bills?"],
  ["Your credit cards", "Copy these from your card app or statement."],
  ["Your choice", "How much do you want to pay today?"],
];

export function Wizard() {
  const { profile, setProfile } = useStore();
  const editing = useSearchParams().get("edit") === "1";
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(null);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (profile && !form) queueMicrotask(() => setForm(editing ? fromProfile(profile) : emptyForm()));
  }, [profile, form, editing]);
  if (!profile || !form) return <Loading />;

  const asOf = editing ? profile.asOf : today();
  const patch = (change: Partial<Form>) => setForm({ ...form, ...change });
  const go = (next: number) => {
    setErrors([]);
    setStep(next);
    setTimeout(() => heading.current?.focus(), 0);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found = problems(form, step, asOf);
    if (found.length) return setErrors(found);
    if (step < STEPS.length - 1) return go(step + 1);
    setBusy(true);
    try {
      const next = toProfile(form, { ...profile, asOf }, editing);
      const result = await api.simulate(next);
      // In "suggest" mode the server's safe payment becomes the proposal.
      if (form.mode === "suggest") next.draft = result.suggestion.draft;
      setProfile(() => next);
      router.push("/plan");
    } catch (error) {
      const failure = error as RequestError;
      setErrors(Object.values(failure.fields ?? {}).length ? Object.values(failure.fields) : [failure.message]);
      setBusy(false);
    }
  };

  const props = { form, patch, asOf };
  return (
    <form className="wizard" onSubmit={submit} noValidate>
      <ol className="progress-steps" aria-label="Progress">
        {STEPS.map(([name], i) => (
          <li key={name} className={i === step ? "now" : i < step ? "done" : ""} aria-current={i === step ? "step" : undefined}>
            <span>{i < step ? "✓" : i + 1}</span>
            <small>{name}</small>
          </li>
        ))}
      </ol>
      <section className="panel">
        <h1 ref={heading} tabIndex={-1}>{STEPS[step][0]}</h1>
        <p className="lead">{STEPS[step][1]}</p>
        {step === 0 && <TodayStep {...props} />}
        {step === 1 && <MoneyStep {...props} />}
        {step === 2 && <CardsStep {...props} />}
        {step === 3 && <ChoiceStep {...props} />}
        {errors.length > 0 && (
          <div className="banner bad" role="alert">
            <ul>{errors.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
        )}
        <div className="wizard-actions">
          {step > 0 ? <button type="button" className="btn big-btn" onClick={() => go(step - 1)}>← Back</button> : <span />}
          <button type="submit" className="btn primary big-btn" disabled={busy}>
            {step < STEPS.length - 1 ? "Next →" : busy ? "Working…" : "Show my advice"}
          </button>
        </div>
      </section>
    </form>
  );
}
