"use client";

import { useRouter } from "next/navigation";
import { Clock } from "lucide-react";
import { addDays } from "@/domain/date";
import { withSplit, withStress, type WireSplit } from "@/domain/scenario";
import { Waves } from "@/components/ui/art";
import { BalanceChart } from "@/components/ui/charts";
import { Slider, TextField } from "@/components/ui/fields";
import { day, fullDay, labelOf, plural, rupees } from "@/components/ui/format";
import { Arrow, ErrorBox, Line, Notice, Skeleton } from "@/components/ui/ui";
import { useStore, type Workspace } from "@/client/store";
import { useSim } from "@/client/useSim";
import { balancePoints, calm, StressFrame, type Base } from "./shared";

export function SalaryDelay() {
  return (
    <StressFrame title="What if salary comes late?" back sub={(b) => (b.concentrated ? `Example with the full ${rupees(b.profile.draft.total)} going ${b.name.replace("All ", "")}.` : "Using your current split.")}>
      {(base, ws) => <View base={base} ws={ws} />}
    </StressFrame>
  );
}

function View({ base, ws }: { base: Base; ws: Workspace }) {
  const store = useStore();
  const router = useRouter();
  const delay = ws.testDelay;
  const p = base.profile;
  const income = p.events.find((e) => e.id === p.stress.salaryEventId);
  const sim = useSim(withStress(calm(p), delay), store.expire);
  const set = (n: number) => store.patch({ testDelay: Math.max(0, Math.min(60, Math.round(n) || 0)) });

  if (!income) return <div className="box"><h2>No income to delay</h2><p className="mt">Add your salary or another income with its date to run this test.</p></div>;

  const arrives = addDays(income.on, delay);
  const result = sim.result && sim.current ? sim.result : null;
  const path = result?.candidate;
  const repair = result?.repair;
  const late = path?.minimums.filter((m) => m.status === "late" || m.status === "unfunded") ?? [];
  const dueBefore = path?.payments.filter((x) => x.kind === "minimum" && x.initiateOn <= arrives) ?? [];
  const below = path ? BigInt(path.cash.lowest) < BigInt(p.reserve) : false;
  const fix = repair && repair.status !== "not_needed" && repair.proposed ? (repair.proposed.byCard as WireSplit) : null;

  const useRepair = () => {
    if (!fix) return;
    store.apply((active) => withStress(withSplit(active, fix), delay), { stressBase: "plan", splitTrial: null });
    router.push("/plan");
  };

  return (
    <>
      <div className="grid stretch" id="what">
        <div className="box">
          <div className="between">
            <h2>Salary delay</h2>
            <div className="ico orange" aria-hidden="true"><Clock size={22} /></div>
          </div>
          <div className="big mt">{plural(delay, "day")}</div>
          <Slider label="Days the salary is late" value={Math.min(delay, 30)} min={0} max={30} onChange={set} valueText={plural(delay, "day")} />
          <div className="between sm"><span>On time</span><span>30 days</span></div>
          <div className="mt"><TextField label="Exact number of days (0–60)" value={String(delay)} inputMode="numeric" onChange={(v) => /^\d{0,2}$/.test(v) && set(Number(v))} /></div>
          <div className="line">
            <Line label="Expected salary" value={fullDay(income.on)} />
            <Line label="New arrival" value={fullDay(arrives)} />
          </div>
          {path && (
            <div className="top">
              <Notice tone={late.length || below ? "warn" : "good"} role="status">
                {late.length
                  ? `${late.map((m) => labelOf(p.cards, m.cardId)).join(" and ")}: the minimum can’t be funded before it is due.`
                  : below && dueBefore[0]
                    ? `${labelOf(p.cards, dueBefore[0].cardId)}’s ${rupees(dueBefore[0].amount)} minimum falls due before salary arrives.`
                    : below
                      ? "Your balance falls below the reserve before the income arrives."
                      : "Every payment fits and your reserve stays intact."}
              </Notice>
            </div>
          )}
        </div>
        <div className="stack">
          <div className="box">
            {sim.error ? (
              <ErrorBox message={sim.error.message} retry={sim.retry} />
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
        </div>
      </div>
      {path && (below || late.length > 0) && (
        <div className="box dark top between phoneStack">
          <Waves />
          <div>
            <h2>{fix ? `Protect your ${rupees(p.reserve)} reserve.` : "Changing the split won’t fix this."}</h2>
            <p className="mt">
              {fix && repair
                ? repair.transfers[0]
                  ? `Move ${rupees(repair.transfers[0].amount)} of today’s payment from ${labelOf(p.cards, repair.transfers[0].from)} to ${labelOf(p.cards, repair.transfers[0].to)}.`
                  : repair.explanation.at(-1)
                : repair?.explanation.join(" ")}
            </p>
          </div>
          <div className="row wrapline">
            {fix && <button type="button" className="btn lime" onClick={useRepair}>Use this fix <Arrow /></button>}
            <button type="button" className="link" onClick={() => router.push("/simulator")}>Compare splits</button>
          </div>
        </div>
      )}
    </>
  );
}
