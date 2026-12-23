"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Check, ArrowLeft } from "lucide-react";
import { carryShocks } from "@/domain/scenario";
import { todayInIndia } from "@/domain/scores";
import { RequestError } from "@/client/api";
import { Arrow, Skeleton } from "@/components/ui/ui";
import { useStore } from "@/client/store";
import { calculate } from "@/client/useSim";
import { emptyForm, fromProfile, problems, toProfile, type Form } from "./form";
import { CardsStep } from "./CardsStep";
import { CashStep, ChoiceStep, MoneyStep } from "./steps";

const STEPS = [
  { name: "Cash & reserve", title: "How much can you use?", lead: "Start with your balance and the cash you want to keep untouched." },
  { name: "Income & bills", title: "What’s coming up?", lead: "Include your next salary and any bills you need to pay." },
  { name: "Credit cards", title: "Add your cards", lead: "Use your latest statement. Select a card to edit its details." },
  { name: "Payment choice", title: "How much to pay?", lead: "Choose where to start. You can adjust your plan later." },
];

export function Wizard() {
  const store = useStore();
  const router = useRouter();
  const wanted = Number(useSearchParams().get("step") ?? "1");
  const step = Number.isInteger(wanted) && wanted >= 1 && wanted <= 4 ? wanted - 1 : 0;
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  const { booting, dataSet, ws, startPersonal } = store;

  useEffect(() => {
    if (!booting && dataSet !== "personal") startPersonal();
  }, [booting, dataSet, startPersonal]);

  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    heading.current?.focus();
  }, [step]);

  if (booting || dataSet !== "personal" || !ws) return <div className="wrap top"><Skeleton label="Opening your details…" /></div>;

  const editing = ws.ready;
  const base = editing ? ws.original : ws.profile;
  const asOf = editing ? base.asOf : todayInIndia();
  const form: Form = ws.form ?? (editing ? fromProfile(ws.original) : emptyForm());
  const patch = (change: Partial<Form>) => {
    setErrors([]);
    store.patch({ form: { ...form, ...change } });
  };
  const go = (index: number) => {
    setErrors([]);
    router.push(`/start?step=${index + 1}`);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      const found = problems(form, step, asOf);
      return found.length ? setErrors(found) : go(step + 1);
    }
    for (let index = 0; index < 4; index++) {
      const found = problems(form, index, asOf);
      if (!found.length) continue;
      if (index !== step) router.push(`/start?step=${index + 1}`);
      return setErrors(found);
    }
    setBusy(true);
    try {
      const next = carryShocks(toProfile(form, { ...base, asOf }, editing), ws.profile);
      const result = await calculate(next);
      // In "suggest" mode the server's safe payment becomes the proposal.
      if (form.mode === "suggest") next.draft = result.suggestion.draft;
      store.finish(next, form);
      router.push("/health");
    } catch (error) {
      const failure = error as RequestError;
      if (failure.status === 401) store.expire();
      const fields = Object.values(failure.fields ?? {});
      setErrors(fields.length ? fields : [failure.message]);
      setBusy(false);
    }
  };

  const props = { form, patch, asOf };
  return (
    <div className="wrap">
      <div className="grid wiz">
        <aside className="side">
          <h2>Your credit profile</h2>
          <ol className="top steplist" aria-label="Progress">
            {STEPS.map(({ name }, i) => (
              <li key={name}>
                <button type="button" className={`step ${i === step ? "sel" : i < step ? "past" : ""}`} aria-current={i === step ? "step" : undefined} disabled={i > step && !editing} onClick={() => go(i)}>
                  <span className="mark">{i < step ? <Check size={16} aria-hidden="true" /> : i + 1}</span>
                  <b>{name}</b>
                </button>
              </li>
            ))}
          </ol>
          <div className="line sm">Use sample amounts to explore the planner. Leave out account and card numbers.</div>
        </aside>
        <form className="box wizmain" onSubmit={submit} noValidate>
          <div className="between">
            <div className="label">Step {step + 1} of 4</div>
            <div className="stepper" style={{ width: "36%" }} aria-hidden="true">
              {STEPS.map((s, i) => <span key={s.name} className={i <= step ? "done" : ""} />)}
            </div>
          </div>
          <h1 ref={heading} tabIndex={-1}>{STEPS[step].title}</h1>
          <p>{STEPS[step].lead}</p>
          <div className="top">
            {step === 0 && <CashStep {...props} />}
            {step === 1 && <MoneyStep {...props} />}
            {step === 2 && <CardsStep {...props} />}
            {step === 3 && <ChoiceStep {...props} onEditCards={() => go(2)} />}
          </div>
          {errors.length > 0 && (
            <div className="top">
              <div className="notice warn" role="alert">
                <ul className="errors">{errors.map((m) => <li key={m}>{m}</li>)}</ul>
              </div>
            </div>
          )}
          <div className="between line">
            {step > 0 ? <button type="button" className="link" onClick={() => go(step - 1)}><ArrowLeft size={16} aria-hidden="true" /> Back</button> : <Link href={editing ? "/health" : "/score"} className="link"><ArrowLeft size={16} aria-hidden="true" /> Back</Link>}
            <button type="submit" className="btn" disabled={busy}>
              {step < 3 ? "Continue" : busy ? "Working…" : "See credit health"} <Arrow />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
