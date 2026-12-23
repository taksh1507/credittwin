"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { CircleDollarSign, Clock } from "lucide-react";
import { addDays } from "@/domain/date";
import { withStress } from "@/domain/scenario";
import { Track, Waves } from "@/components/ui/art";
import { day, plural, rupees } from "@/components/ui/format";
import { Arrow, ErrorBox, Line, Notice, Skeleton } from "@/components/ui/ui";
import { useStore, type Workspace } from "@/client/store";
import { useSim, type Sim } from "@/client/useSim";
import { scenarioText } from "../shared";
import { StressFrame, type Base } from "./shared";

export function StressOverview() {
  return (
    <StressFrame title="Stress tests" sub={() => "See what could put your payment plan at risk."}>
      {(base, ws) => <View base={base} ws={ws} />}
    </StressFrame>
  );
}

const LABEL: Record<string, string> = {
  reserve: "keep the cash reserve",
  zero: "stay above ₹0",
  minimum: "cover every minimum on time",
  snapshot: "post before the next reporting date",
  target: "reach your goal on time",
};

function ScenarioCard(props: { sim: Sim; tone: string; icon: ReactNode; title: string; text: (used: bigint, missed: boolean) => string; to: string; reserve: bigint }) {
  const router = useRouter();
  const { sim, title, reserve } = props;
  const path = sim.result && sim.current ? sim.result.candidate : null;
  if (sim.error) return <div className="box"><h2>{title}</h2><div className="top"><ErrorBox message={sim.error.message} retry={sim.retry} /></div></div>;
  if (!path) return <div className="box"><h2>{title}</h2><div className="top"><Skeleton /></div></div>;
  const lowest = BigInt(path.cash.lowest);
  const floor = lowest < 0n ? 0n : lowest;
  const used = reserve > floor ? reserve - floor : 0n;
  const share = reserve > 0n ? Number(((floor > reserve ? reserve : floor) * 100n) / reserve) : floor > 0n ? 100 : 0;
  const missed = path.minimums.some((m) => m.status === "late" || m.status === "unfunded");
  return (
    <div className="box">
      <div className="between">
        <div className={`ico ${props.tone}`} aria-hidden="true">{props.icon}</div>
        <span className={used > 0n || lowest < 0n ? "pill warn" : "pill"}>{lowest < 0n ? `${rupees(-lowest)} short` : used > 0n ? `${rupees(used)} used` : "Reserve intact"}</span>
      </div>
      <h2 className="top">{title}</h2>
      <p className="mt">{props.text(used, missed)}</p>
      <div className="top"><div className="label">Lowest balance</div></div>
      <div className="num mt">{rupees(lowest)}</div>
      <Track share={share} label={`Lowest balance ${rupees(lowest)} against a reserve of ${rupees(reserve)}`} />
      <div className="between"><small>₹0</small><small>{rupees(reserve)} reserve</small></div>
      <div className="top"><button type="button" className="btn out full" onClick={() => router.push(props.to)}>Explore scenario <Arrow /></button></div>
    </div>
  );
}

function View({ base, ws }: { base: Base; ws: Workspace }) {
  const { expire } = useStore();
  const p = base.profile;
  const delay = ws.testDelay;
  const expense = ws.testExpense;
  // Each card changes one thing. Shocks already in the current plan stay in every figure.
  const salaryOnly = useSim(withStress(p, delay), expire);
  const expenseOnly = useSim(withStress(p, p.stress.delayDays, expense), expire);
  const both = useSim(withStress(p, delay, expense), expire);
  const shocked = p.stress.delayDays > 0 || p.stress.emergency.amount !== "0";
  const income = p.events.find((e) => e.id === p.stress.salaryEventId);
  const reserve = BigInt(p.reserve);
  const report = salaryOnly.result?.stress;

  return (
    <>
      <div className="box dark">
        <Waves />
        <div className="label">Test scenario · {base.name}</div>
        <h2 className="featuretext top">How much of your reserve would you use?</h2>
        <p className="mt">
          Start with {rupees(p.draft.total)} paid {base.concentrated ? base.name.replace("All ", "") : "as planned"} and a {rupees(p.reserve)} reserve. Test each change separately.
          {shocked ? ` Your current plan already has ${scenarioText(p)}, and each test keeps it.` : ""}
        </p>
      </div>
      <div className="two top phoneStack">
        <ScenarioCard
          sim={salaryOnly}
          reserve={reserve}
          tone="blue"
          icon={<Clock size={22} />}
          title={`Salary ${plural(delay, "day")} late`}
          text={(used, missed) =>
            !income ? "Add an income entry to test a delay." : missed ? "A minimum can’t be funded before the delayed deposit." : used > 0n ? "A card minimum is due before the delayed deposit." : "Every payment still fits with the reserve intact."}
          to="/stress/salary"
        />
        <ScenarioCard
          sim={expenseOnly}
          reserve={reserve}
          tone="purple"
          icon={<CircleDollarSign size={22} />}
          title={`Extra bill of ${rupees(expense.amount)}`}
          text={(used) => (used > 0n ? `An extra bill on ${day(expense.on)} eats into your reserve before the next income.` : `An extra bill on ${day(expense.on)} still leaves your reserve intact.`)}
          to="/stress/expense"
        />
      </div>
      {both.result && both.current && (
        <div className="top">
          <Notice tone={BigInt(both.result.candidate.cash.lowest) < reserve ? "warn" : "good"}>
            Both at once: lowest balance {rupees(both.result.candidate.cash.lowest)} on {day(both.result.candidate.cash.lowestOn)}.
          </Notice>
        </div>
      )}
      {report && (
        <details className="box top">
          <summary><b>Where each limit breaks</b></summary>
          {report.salary?.boundaries.map((b) => (
            <Line
              key={`s-${b.constraint}`}
              label={`Salary delay · ${LABEL[b.constraint]}`}
              value={b.alreadyFails ? "Fails already on time" : b.firstFail ? `First fails ${b.firstFail.label}${b.lastPass ? ` · last passes ${b.lastPass.label}` : ""}` : `Passes up to ${b.testedTo} days (not tested beyond)`}
            />
          ))}
          {report.lag.map((b) => (
            <Line key={`l-${b.constraint}`} label={`Posting delay · ${LABEL[b.constraint]}`} value={b.alreadyFails ? "Fails at same-day posting" : b.firstFail ? `First fails at ${b.firstFail.label}` : `Passes up to ${b.testedTo} days`} />
          ))}
          {report.notes.map((n) => <p key={n} className="note">{n}</p>)}
          {income && <p className="note">Salary is expected on {day(income.on)}; a {delay}-day delay moves it to {day(addDays(income.on, delay))}.</p>}
        </details>
      )}
    </>
  );
}
