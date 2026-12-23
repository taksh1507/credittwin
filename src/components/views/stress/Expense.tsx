"use client";

import { useRouter } from "next/navigation";
import { CircleDollarSign } from "lucide-react";
import { addDays } from "@/domain/date";
import { splitBudget, withSplit, withStress } from "@/domain/scenario";
import { Waves } from "@/components/ui/art";
import { BalanceChart } from "@/components/ui/charts";
import { DateField, MoneyField } from "@/components/ui/fields";
import { day, rupees } from "@/components/ui/format";
import { Arrow, ErrorBox, Line, Notice, Skeleton } from "@/components/ui/ui";
import { useStore, type Workspace } from "@/client/store";
import { useSim } from "@/client/useSim";
import { balancePoints, calm, StressFrame, type Base } from "./shared";

const PRESETS = ["0", "200000", "500000", "1000000"];

export function EmergencyExpense() {
  return (
    <StressFrame title="An unexpected expense" back sub={(b) => (b.concentrated ? `Example with the full ${rupees(b.profile.draft.total)} going ${b.name.replace("All ", "")}.` : "Using your current split.")}>
      {(base, ws) => <View base={base} ws={ws} />}
    </StressFrame>
  );
}

function View({ base, ws }: { base: Base; ws: Workspace }) {
  const store = useStore();
  const router = useRouter();
  const p = base.profile;
  const expense = ws.testExpense;
  const sim = useSim(withStress(calm(p), 0, expense), store.expire);
  const without = useSim(withStress(calm(p), 0, { amount: "0", on: expense.on }), store.expire);
  const result = sim.result && sim.current ? sim.result : null;
  const path = result?.candidate;
  const set = (change: Partial<Workspace["testExpense"]>) => store.patch({ testExpense: { ...expense, ...change } });
  const income = p.events.find((e) => e.id === p.stress.salaryEventId);
  const below = path ? BigInt(path.cash.lowest) < BigInt(p.reserve) : false;
  const amount = BigInt(expense.amount);

  // A budget smaller by the expense, checked by replaying it before it is offered.
  const smaller = BigInt(p.draft.total) - amount;
  const byCard = below && amount > 0n && smaller > 0n ? splitBudget(p, smaller.toString()) : null;
  const revised = byCard ? withStress(calm(withSplit(p, byCard)), 0, expense) : null;
  const check = useSim(revised, store.expire);
  const revisedOk =
    !!revised && check.current && !!check.result && check.result.candidate.cash.reserveGap === "0" &&
    check.result.candidate.minimums.every((m) => m.status !== "late" && m.status !== "unfunded");

  const checking = !!revised && !check.current && !check.error;

  const adjust = () => {
    if (!byCard) return;
    store.apply((active) => withStress(withSplit(active, byCard), 0, expense), { stressBase: "plan", splitTrial: null });
    router.push("/plan");
  };

  const emi = path?.rows.find((r) => r.date === path.cash.lowestOn && r.type === "debit" && p.events.find((e) => e.id === r.id)?.kind === "emi");
  const report = without.result && without.current ? without.result.stress.emergency : null;

  return (
    <>
      <div className="grid stretch" id="what">
        <div className="box">
          <div className="between">
            <h2>Extra bill</h2>
            <div className="ico orange" aria-hidden="true"><CircleDollarSign size={22} /></div>
          </div>
          <div className="big mt">{rupees(expense.amount)}</div>
          <div className="row seg top" role="group" aria-label="Preset amounts">
            {PRESETS.map((v) => (
              <button key={v} type="button" aria-pressed={expense.amount === v} onClick={() => set({ amount: v })}>{rupees(v)}</button>
            ))}
          </div>
          <div className="mt"><MoneyField label="Exact amount" value={expense.amount} onChange={(v) => v !== null && set({ amount: v })} /></div>
          <div className="top">
            <DateField label="Expense date" value={expense.on} min={p.asOf} max={addDays(p.asOf, 700)} onChange={(on) => on && on >= p.asOf && set({ on })} />
          </div>
          {path && (
            <div className="top">
              <Notice tone={below ? "warn" : "good"} role="status">
                {emi ? (
                  <>Your {rupees(-BigInt(emi.delta))} EMI leaves <b>{rupees(emi.balance)}</b> on {day(emi.date)}.</>
                ) : (
                  <>Your lowest balance would be <b>{rupees(path.cash.lowest)}</b> on {day(path.cash.lowestOn)}.</>
                )}
              </Notice>
            </div>
          )}
        </div>
        <div className="stack">
          <div className="box">
            {sim.error ? (
              <ErrorBox message={Object.values(sim.error.fields)[0] ?? sim.error.message} retry={sim.retry} />
            ) : !path ? (
              <Skeleton />
            ) : (
              <>
                <div className="between">
                  <h2>Bank balance</h2>
                  <span className={below ? "pill warn" : "pill"}>{below ? "Below reserve" : "Reserve intact"}</span>
                </div>
                <div className={below ? "num red top" : "num top"}>{rupees(path.cash.lowest)}</div>
                <small>Lowest balance on {day(path.cash.lowestOn)}</small>
                <BalanceChart points={balancePoints(path, income?.on)} reserve={p.reserve as string} caption="Balance after each event, ending when salary arrives, before the next card payments." />
              </>
            )}
          </div>
          {report && (
            <div className="box">
              <h3>Largest extra bill on {day(report.on)}</h3>
              <Line label="With the planned salary-day top-up" value={report.spareForReserve === null ? "Reserve already broken" : rupees(report.spareForReserve)} />
              <Line label="Without that top-up" value={report.spareWithoutTopUp === null ? "Reserve already broken" : rupees(report.spareWithoutTopUp)} />
              {report.replay && <p className="note">Replayed: at the limit the lowest balance is {rupees(report.replay.atLimit)}; ₹1 more gives {rupees(report.replay.oneRupeeAbove)}.</p>}
            </div>
          )}
        </div>
      </div>
      {path && below && (
        <div className="box dark top between phoneStack">
          <Waves />
          <div>
            <h2>{checking ? "Calculating…" : revisedOk ? `Leave ${rupees(amount)} for the bill.` : "A smaller payment alone may not cover this."}</h2>
            <p className="mt">
              {checking
                ? "Trying a smaller budget."
                : revisedOk
                ? `Try a ${rupees(smaller)} budget. The replay keeps the minimums and your reserve.`
                : "Check the dates, or ask the biller or card issuer about timing before the money is due."}
            </p>
          </div>
          {revisedOk && <button type="button" className="btn lime" onClick={adjust}>Adjust budget <Arrow /></button>}
        </div>
      )}
    </>
  );
}
