"use client";

// The payment checklist. Marking a payment only records what you did; no money moves.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { remainingProfile } from "@/domain/replan";
import { parseProfile, toWire, type WireProfile } from "@/domain/schema";
import type { PlanDetail } from "@/client/api";
import { CardChip, Waves } from "@/components/ui/art";
import { DateField, Modal, MoneyField } from "@/components/ui/fields";
import { day, fullDay, labelOf, plural, rupees } from "@/components/ui/format";
import { Arrow, ErrorBox, Line, Notice, OutArrow, PageHead, Skeleton } from "@/components/ui/ui";
import { fromProfile } from "@/components/start/form";
import { useStore } from "@/client/store";
import { savedOn } from "./SavedPlans";
import { useObserve, usePlan } from "./useObserve";

/** "22 December", with the year only when it differs from the plan's. */
const heading = (iso: string, asOf: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", ...(iso.slice(0, 4) === asOf.slice(0, 4) ? {} : { year: "numeric" }), timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

type Action = PlanDetail["progress"]["actions"][number];
type Editing = { action: Action; type: "initiation" | "posting" };

export function Checklist({ id }: { id: string }) {
  const store = useStore();
  const { plan, setPlan, error, retry } = usePlan(store.booting ? null : id);
  if (error)
    return (
      <section className="box empty stack">
        <h1>{error.status === 404 ? "Plan not found" : "This plan could not be opened"}</h1>
        <ErrorBox message={error.message} retry={error.status === 404 ? undefined : retry} />
        <div><Link href="/plans" className="btn">All plans</Link></div>
      </section>
    );
  if (!plan) return <div className="top"><Skeleton label="Opening your plan…" /></div>;
  return <View plan={plan} setPlan={setPlan} />;
}

function View({ plan, setPlan }: { plan: PlanDetail; setPlan: (p: PlanDetail) => void }) {
  const store = useStore();
  const router = useRouter();
  const { send, busy, problem, clear } = useObserve(plan.id, setPlan);
  const [editing, setEditing] = useState<Editing | null>(null);
  const cards = plan.input.cards;
  const actions = [...plan.progress.actions].sort((a, b) => a.initiateOn.localeCompare(b.initiateOn) || a.cardId.localeCompare(b.cardId));
  const dates = [...new Set(actions.map((a) => a.initiateOn))];
  const paid = actions.filter((a) => a.remainingToInitiate === "0").length;
  const sum = (pick: (a: Action) => string) => actions.reduce((t, a) => t + BigInt(pick(a)), 0n);
  const still = sum((a) => a.remainingToInitiate);
  const started = sum((a) => a.initiated);
  const conditional = new Set(plan.result.path?.rows.filter((r) => r.conditional).map((r) => r.id) ?? []);
  const delay = plan.input.stress.delayDays;
  const expense = plan.input.stress.emergency;
  const records = plan.progress.timeline.filter((t) => t.data.type === "initiation" || t.data.type === "posting");

  const changeSplit = () => {
    const input = parseProfile(plan.input);
    const acts = plan.result.actions.map((a) => ({ ...a, amount: BigInt(a.amount) }));
    const observations = plan.progress.timeline.map((o) => ({
      id: o.id,
      seq: o.seq,
      createdAt: o.createdAt,
      data: "amount" in o.data ? { ...o.data, amount: BigInt(o.data.amount) } : "balance" in o.data ? { ...o.data, balance: BigInt(o.data.balance) } : o.data,
    }));
    const left = remainingProfile(input, acts, observations as Parameters<typeof remainingProfile>[2]);
    const next = toWire(left.profile) as unknown as WireProfile;
    const parentPlan = { id: plan.id, label: plan.label };
    if (left.sent === 0n) {
      store.openPlan(plan.dataSet, plan.input as unknown as WireProfile, { parentPlan });
      return router.push("/simulator/split");
    }
    // Money already sent is left out, so the person confirms today's figures before planning again.
    store.openPlan(plan.dataSet, next, { parentPlan, ready: !left.needsFreshBalances, form: fromProfile(next) });
    router.push(left.needsFreshBalances && plan.dataSet === "personal" ? "/start?step=1" : "/plan");
  };

  return (
    <>
      <PageHead
        title={plan.label}
        sub={`Saved ${savedOn(plan.createdAt)} · ${cards.map((c) => rupees(plan.input.draft.byCard[c.id] ?? "0")).join(" + ")} first · ${delay ? `Salary ${plural(delay, "day")} late` : "Salary on time"}${expense.amount !== "0" ? ` · ${rupees(expense.amount)} extra expense` : ""}`}
        action={<Link href="/plans" className="btn out">All plans <OutArrow /></Link>}
      />
      <div className="grid">
        <div className="box">
          <div className="between">
            <h2>Payment checklist</h2>
            <span className="pill">{paid} of {actions.length}</span>
          </div>
          {problem && !editing && <div className="top"><ErrorBox message={problem} /></div>}
          {actions.length === 0 && <p className="top">This plan has no payments to start.</p>}
          {dates.map((date) => (
            <div key={date}>
              <div className="top"><div className="label">{heading(date, plan.input.asOf)}</div></div>
              {actions.filter((a) => a.initiateOn === date).map((a) => {
                const i = cards.findIndex((c) => c.id === a.cardId);
                const name = labelOf(cards, a.cardId);
                const done = a.remainingToInitiate === "0";
                const unposted = BigInt(a.initiated) - BigInt(a.posted);
                const posted = a.remainingToPost === "0";
                return (
                  <div className="between item" key={a.actionId}>
                    <div className="row">
                      <CardChip id={a.cardId} index={i} />
                      <div>
                        <b>{rupees(a.planned)} to {name}</b>
                        <small>
                          Expected {day(a.postOn)}
                          {conditional.has(a.actionId) ? " · only after salary clears" : ""}
                          {!done && a.initiated !== "0" ? ` · ${rupees(a.initiated)} paid so far` : ""}
                          {a.posted !== "0" ? ` · ${rupees(a.posted)} posted` : ""}
                        </small>
                      </div>
                    </div>
                    <div className="row gap checkacts">
                      {done && <span className="pill">{posted ? "Posted" : "Paid"}</span>}
                      {!done && (
                        <button type="button" className="btn out mini" aria-label={`Mark paid: ${rupees(a.planned)} to ${name} on ${day(a.initiateOn)}`} onClick={() => { clear(); setEditing({ action: a, type: "initiation" }); }}>
                          Mark paid
                        </button>
                      )}
                      {unposted > 0n && (
                        <button type="button" className="btn out mini" aria-label={`Confirm posted: ${name}, ${day(a.initiateOn)}`} onClick={() => { clear(); setEditing({ action: a, type: "posting" }); }}>
                          Posted?
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
          <div className="top"><Notice>Marking a payment only updates your checklist. No payment is sent.</Notice></div>
          {records.length > 0 && (
            <details className="top">
              <summary><b>Records and corrections</b></summary>
              {records.map((r) => {
                const data = r.data as { type: string; actionId: string; amount: string; on: string };
                const action = actions.find((a) => a.actionId === data.actionId);
                const what = `${data.type === "initiation" ? "Paid" : "Posted"} ${rupees(data.amount)}, ${action ? labelOf(cards, action.cardId) : ""}, ${day(data.on)}`;
                return (
                  <div className="between item" key={r.id}>
                    <span className={r.reversed ? "sm struck" : "sm"}>{what}</span>
                    {r.reversed ? (
                      <span className="tag">Withdrawn</span>
                    ) : (
                      <button type="button" className="btn out mini" disabled={busy} aria-label={`Withdraw record: ${what}`} onClick={() => send([{ type: "reversal", targetId: r.id }])}>Withdraw</button>
                    )}
                  </div>
                );
              })}
            </details>
          )}
          {(plan.result.warnings.length > 0 || plan.result.path) && (
            <details className="top">
              <summary><b>What this plan assumed</b></summary>
              {plan.result.path && <Line label={`Lowest bank balance (${day(plan.result.path.cash.lowestOn)})`} value={rupees(plan.result.path.cash.lowest)} />}
              {plan.result.warnings.map((w) => <p key={w} className="note">{w}</p>)}
              {plan.result.assumptions.map((a) => <p key={a} className="note">{a}</p>)}
            </details>
          )}
        </div>
        <div className="stack">
          <div className="box dark">
            <Waves />
            <div className="label">Still to pay</div>
            <div className="big mt">{rupees(still)}</div>
            <div className="plansteps" role="img" aria-label={`${paid} of ${actions.length} payments marked paid`}>
              {actions.map((a) => <span key={a.actionId} className={a.remainingToInitiate === "0" ? "done" : ""} />)}
            </div>
            <p>{plural(paid, "payment")} marked paid · {rupees(started)}</p>
            <div className="line"><button type="button" className="link" onClick={changeSplit}>Change my split <Arrow /></button></div>
          </div>
          <div className="box">
            <h2>Has the payment posted?</h2>
            <p className="mt">Check your actual balances against the plan.</p>
            <div className="top"><Link href="/progress/statements" className="btn out full">Check statements <Arrow /></Link></div>
          </div>
        </div>
      </div>
      <Modal open={editing !== null} title={editing?.type === "posting" ? "Confirm it posted" : "Mark as paid"} onClose={() => setEditing(null)}>
        {editing && (
          <RecordForm
            key={`${editing.action.actionId}-${editing.type}`}
            plan={plan}
            editing={editing}
            today={store.dataSet === "personal" ? store.today : null}
            busy={busy}
            problem={problem}
            onSubmit={async (record) => (await send([record])) && setEditing(null)}
          />
        )}
        <p className="note">Saved {fullDay(plan.input.asOf)} figures stay unchanged. This only adds a record.</p>
      </Modal>
    </>
  );
}

function RecordForm(props: {
  plan: PlanDetail;
  editing: Editing;
  today: string | null;
  busy: boolean;
  problem: string | null;
  onSubmit: (record: Record<string, unknown>) => void;
}) {
  const { action, type } = props.editing;
  const most = type === "initiation" ? BigInt(action.remainingToInitiate) : BigInt(action.initiated) - BigInt(action.posted);
  const planned = type === "initiation" ? action.initiateOn : action.postOn;
  const [amount, setAmount] = useState<string | null>(most.toString());
  const [on, setOn] = useState(props.today && planned > props.today ? props.today : planned);
  const [local, setLocal] = useState<string | null>(null);

  return (
    <form
      className="stack"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!amount || amount === "0") return setLocal("Enter the amount.");
        if (props.today && on > props.today) return setLocal("Record a payment once it has happened: choose today or earlier.");
        setLocal(null);
        props.onSubmit({ type, actionId: action.actionId, amount, on });
      }}
    >
      <MoneyField label={type === "initiation" ? "Amount you paid" : "Amount the card shows as received"} value={amount} onChange={setAmount} hint={`${rupees(most)} left to record`} />
      <DateField label={type === "initiation" ? "Date you paid" : "Date it posted"} value={on} min={props.plan.input.asOf} max={props.today ?? undefined} onChange={(v) => v && setOn(v)} />
      {(local ?? props.problem) && <ErrorBox message={(local ?? props.problem)!} />}
      <button type="submit" className="btn" disabled={props.busy}>{props.busy ? "Saving…" : type === "initiation" ? "Mark paid" : "Confirm posted"}</button>
    </form>
  );
}
