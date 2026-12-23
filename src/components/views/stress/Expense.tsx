"use client";

import { useRouter } from "next/navigation";
import { CircleDollarSign } from "lucide-react";
import { addDays } from "@/domain/date";
import { withSplit, withStress, type WireSplit } from "@/domain/scenario";
import { Waves } from "@/components/ui/art";
import { BalanceChart } from "@/components/ui/charts";
import { DateField, MoneyField } from "@/components/ui/fields";
import { day, rupees } from "@/components/ui/format";
import { Arrow, ErrorBox, Line, Notice, Skeleton } from "@/components/ui/ui";
import { useStore, type Workspace } from "@/client/store";
import { useSim } from "@/client/useSim";
import { correctionText, scenarioText } from "../shared";
import { balancePoints, StressFrame, type Base } from "./shared";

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
  // Only the expense is being tried here. An active salary delay stays in every figure.
  const sim = useSim(withStress(p, p.stress.delayDays, expense), store.expire);
  const without = useSim(withStress(p, p.stress.delayDays, { amount: "0", on: expense.on }), store.expire);
  const result = sim.result && sim.current ? sim.result : null;
  const path = result?.candidate;
  const set = (change: Partial<Workspace["testExpense"]>) => store.patch({ testExpense: { ...expense, ...change } });
  const income = p.events.find((e) => e.id === p.stress.salaryEventId);
  const arrives = income && addDays(income.on, p.stress.delayDays);
  const below = path ? BigInt(path.cash.lowest) < BigInt(p.reserve) : false;
  const late = path?.minimums.some((m) => m.status === "late" || m.status === "unfunded") ?? false;

  // The engine's own correction for this exact scenario, so nothing is subtracted from the budget twice.
  const repair = result?.repair;
  const fix = repair?.status !== "not_needed" && repair?.proposed ? repair.proposed : null;
  const smaller = !!fix && fix.total !== p.draft.total;

  const adjust = () => {
    if (!fix) return;
    const byCard = fix.byCard as WireSplit;
    store.apply((active) => withStress(withSplit(active, byCard), active.stress.delayDays, expense), { stressBase: "plan", splitTrial: null, testExpense: expense });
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
          <p className="note">Current plan: {scenarioText(p)}.</p>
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
                <BalanceChart points={balancePoints(path, arrives)} reserve={p.reserve as string} caption="Balance after each event, ending when salary arrives, before the next card payments." />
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
      {path && repair && (below || late) && (
        <div className="box dark top between phoneStack">
          <Waves />
          <div>
            <h2>{!fix ? "A smaller payment alone may not cover this." : smaller ? `Try a ${rupees(fix.total)} budget.` : `Protect your ${rupees(p.reserve)} reserve.`}</h2>
            <p className="mt">
              {fix ? `${correctionText(p, repair)} The replay keeps the minimums and your reserve.` : "Check the dates, or ask the biller or card issuer about timing before the money is due."}
            </p>
          </div>
          {fix && <button type="button" className="btn lime" onClick={adjust}>{smaller ? "Adjust budget" : "Use this fix"} <Arrow /></button>}
        </div>
      )}
    </>
  );
}
