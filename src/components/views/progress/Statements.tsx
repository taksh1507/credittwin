"use client";

// Dated balances from your issuer, compared with the saved projection for the same date.
import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { formatDate } from "@/domain/date";
import type { PlanDetail } from "@/client/api";
import { CardChip } from "@/components/ui/art";
import { DateField, MoneyField, SelectField, TextField } from "@/components/ui/fields";
import { fullDay, labelOf, rupees } from "@/components/ui/format";
import { ErrorBox, Line, OutArrow, Notice, PageHead, Skeleton } from "@/components/ui/ui";
import { useStore } from "@/client/store";
import { useObserve, usePlan } from "@/components/views/plans/useObserve";
import { SampleEvidence } from "./SampleEvidence";

const EVIDENCE: Record<string, [warn: boolean, label: string]> = {
  match: [false, "Matches forecast"],
  discrepancy: [true, "Does not match"],
  pending_posting: [true, "Posting not confirmed"],
  await_newer: [false, "Await newer data"],
  stale_check: [true, "Check for an update"],
  predates_plan: [false, "Before this plan"],
  recorded: [false, "Recorded"],
  review_flag: [true, "Needs review"],
};

export function Statements() {
  const store = useStore();
  const plans = [...store.plans].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const [chosen, setChosen] = useState<string | null>(null);
  const id = plans.find((p) => p.id === chosen)?.id ?? plans[0]?.id ?? null;
  const { plan, setPlan, error, retry } = usePlan(id);

  return (
    <>
      <PageHead title="Check your statements" sub="Compare projected balances with the amounts your issuer shows." action={<Link href={id ? `/plans/${id}` : "/plan"} className="btn out">View plan <OutArrow /></Link>} />
      {store.booting ? (
        <Skeleton />
      ) : !id ? (
        <div className="box empty stack">
          <h2>Save a plan first</h2>
          <p>Statements are compared with a saved plan, so the projection cannot change after the fact.</p>
          <div><Link href="/plan" className="btn">Open your plan</Link></div>
        </div>
      ) : (
        <>
          {plans.length > 1 && (
            <div className="box top">
              <SelectField label="Plan to compare" value={id} onChange={setChosen} options={plans.map((p) => [p.id, `${p.label} (version ${p.revision})`])} />
            </div>
          )}
          {error ? <ErrorBox message={error.message} retry={retry} /> : !plan ? <Skeleton /> : <Compare key={plan.id} plan={plan} setPlan={setPlan} />}
        </>
      )}
    </>
  );
}

function Compare({ plan, setPlan }: { plan: PlanDetail; setPlan: (p: PlanDetail) => void }) {
  const store = useStore();
  const { send, busy, problem } = useObserve(plan.id, setPlan);
  const [target, setTarget] = useState<string | null>(null);
  const { cards, usage, timeline } = plan.progress;

  return (
    <>
      <div className="two phoneStack">
        {cards.map((c, i) => (
          <CardPanel
            key={c.cardId}
            plan={plan}
            index={i}
            card={c}
            busy={busy}
            problem={target === c.cardId ? problem : null}
            today={store.today}
            send={(record) => {
              setTarget(c.cardId);
              return send([record]);
            }}
          />
        ))}
      </div>
      <div className="top">
        <Notice>A payment marked paid can take time to post. Check the statement date before comparing balances.</Notice>
      </div>
      {usage.observed && usage.projectedOnSameDate && (
        <div className="box top">
          <h2>On {fullDay(usage.observedOn!)}</h2>
          <Line label="Projected utilisation on this date" value={percent(usage.projectedOnSameDate)} />
          <Line label="Observed utilisation" value={percent(usage.observed)} />
        </div>
      )}
      <details className="box top">
        <summary><b>Other evidence and history</b></summary>
        <div className="stack top">
          {plan.dataSet === "demo" && (
            <div>
              <h3>Sample records (fictional)</h3>
              <SampleEvidence plan={plan} busy={busy} send={(records) => { setTarget(null); return send(records); }} />
            </div>
          )}
          <LoanForm plan={plan} busy={busy} today={store.today} send={(record) => { setTarget(null); return send([record]); }} />
          {problem && !target && <ErrorBox message={problem} />}
          <div>
            <h3>What has been recorded</h3>
            {timeline.length === 0 && <p className="mt">Nothing yet.</p>}
            {[...timeline].reverse().map((t) => {
              const [warn, label] = EVIDENCE[t.assessment.status];
              return (
                <div className="item" key={t.id}>
                  <div className="between">
                    <span className={t.reversed ? "sm struck" : "sm"}>{t.assessment.message}</span>
                    <span className={t.reversed ? "tag" : warn ? "pill warn" : "tag"}>{t.reversed ? "Withdrawn" : label}</span>
                  </div>
                  {!t.reversed && t.data.type !== "reversal" && (
                    <button type="button" className="link" disabled={busy} onClick={() => { setTarget(null); void send([{ type: "reversal", targetId: t.id }]); }}>Withdraw</button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </details>
    </>
  );
}

const percent = (u: { status: string; balance: string | null; limit: string | null }) =>
  u.status === "ok" && u.limit !== "0" ? `${Number((BigInt(u.balance!) * 1000n) / BigInt(u.limit!)) / 10}%` : "Unknown";

function CardPanel(props: {
  plan: PlanDetail;
  index: number;
  card: PlanDetail["progress"]["cards"][number];
  busy: boolean;
  problem: string | null;
  today: string;
  send: (record: Record<string, unknown>) => Promise<boolean>;
}) {
  const { plan, card } = props;
  const [balance, setBalance] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [local, setLocal] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const name = labelOf(plan.input.cards, card.cardId);
  const planned = plan.progress.actions.filter((a) => a.cardId === card.cardId).reduce((t, a) => t + BigInt(a.planned), 0n);
  const observed = card.observed;
  const difference = observed ? plan.progress.timeline.filter((t) => !t.reversed && t.data.type === "balance" && t.data.cardId === card.cardId).at(-1)?.assessment : null;
  const [warn, label] = observed ? EVIDENCE[observed.status] : [false, "Awaiting entry"];

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (balance === null) return setLocal("Enter the balance shown.");
    if (!date) return setLocal("Choose the statement date.");
    setLocal(null);
    const viewedOn = date > props.today ? date : props.today;
    if (await props.send({ type: "balance", cardId: card.cardId, balance, reportedOn: date, viewedOn, source: "Manual entry" })) {
      setBalance(null);
      setDate("");
      setRound((n) => n + 1);
    }
  };

  return (
    <form className="box" onSubmit={add} noValidate aria-label={`${name} statement`}>
      <div className="between">
        <div className="row">
          <CardChip id={card.cardId} index={props.index} />
          <h2>{name}</h2>
        </div>
        <span className={warn ? "pill warn" : "tag"}>{label}</span>
      </div>
      <div className="num top">{rupees(card.projectedBalance)}</div>
      <p>Projected after all planned payments</p>
      <div className="line">
        <Line label="Original balance" value={rupees(card.originalBalance)} />
        <Line label="Payments planned" value={rupees(planned)} />
        {observed && <Line label={`Observed on ${formatDate(observed.reportedOn)}`} value={rupees(observed.balance)} />}
        {difference?.predicted != null && difference.difference != null && (
          <>
            <Line label="Projected for that date" value={rupees(difference.predicted)} />
            <Line label="Observed minus projected" value={rupees(difference.difference)} tone={difference.difference === "0" ? "green" : "red"} />
          </>
        )}
      </div>
      {observed && <p className="note">{observed.message}</p>}
      <div className="two top myfields">
        <MoneyField key={round} label="Observed balance" value={balance} onChange={setBalance} optional />
        <DateField label="As of" value={date} min="2000-01-01" onChange={setDate} />
      </div>
      {(local ?? props.problem) && <div className="top"><ErrorBox message={(local ?? props.problem)!} /></div>}
      <div className="top"><button type="submit" className="btn out full" disabled={props.busy}>Add observation <Plus size={16} aria-hidden="true" /></button></div>
    </form>
  );
}

function LoanForm(props: { plan: PlanDetail; busy: boolean; today: string; send: (record: Record<string, unknown>) => Promise<boolean> }) {
  const [loan, setLoan] = useState("");
  const [status, setStatus] = useState("closed");
  const [date, setDate] = useState(props.plan.input.asOf);
  const [local, setLocal] = useState<string | null>(null);
  return (
    <form
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        if (!loan.trim()) return setLocal("Name the loan.");
        setLocal(null);
        const viewedOn = date > props.today ? date : props.today;
        if (await props.send({ type: "loan_status", loan: loan.trim(), status, reportedOn: date, viewedOn, source: "Manual entry" })) setLoan("");
      }}
    >
      <h3>A loan shown on a report</h3>
      <div className="two mt phoneStack">
        <TextField label="Loan" value={loan} onChange={setLoan} hint="A nickname. No account numbers." error={local} />
        <SelectField label="Shown as" value={status} onChange={setStatus} options={[["closed", "Closed (with closure evidence)"], ["active", "Still active"]]} />
        <DateField label="Account reporting date" value={date} onChange={(v) => v && setDate(v)} />
      </div>
      <button type="submit" className="btn out mt" disabled={props.busy}>Add loan record</button>
    </form>
  );
}
