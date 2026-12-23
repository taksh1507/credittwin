"use client";

import Link from "next/link";
import { Target } from "lucide-react";
import { useState } from "react";
import { addDays } from "@/domain/date";
import type { WireProfile } from "@/domain/schema";
import type { Result } from "@/client/api";
import { Guard } from "@/components/Guard";
import { Waves } from "@/components/ui/art";
import { DateField, Slider, TextField } from "@/components/ui/fields";
import { day, plural, rupees } from "@/components/ui/format";
import { Arrow, Line, Notice } from "@/components/ui/ui";
import { useStore } from "@/client/store";
import { SavePlanDialog, useSavePlan } from "@/components/views/plan/SavePlan";
import { SplitColumns } from "../shared";
import { SimulatorFrame } from "./Frame";

export function GoalView() {
  return <Guard>{(profile, result) => <View profile={profile} result={result} />}</Guard>;
}

const STATUS: Record<string, [string, boolean]> = {
  met_already: ["Already met", true],
  met_at_risk: ["Met, but not safe", false],
  feasible: ["Within budget", true],
  at_risk: ["Reserve at risk", false],
  not_by_date: ["Not by that date", false],
  infeasible: ["Cash gap", false],
  missed_cutoff: ["Cutoff missed", false],
  blocked: ["Missing details", false],
  no_target: ["No goal yet", false],
};

function View({ profile, result }: { profile: WireProfile; result: Result }) {
  const store = useStore();
  const save = useSavePlan();
  const goal = result.target;
  const set = profile.target;
  const usage = result.health.usage;
  const postedBy = set?.postedBy ?? addDays(profile.asOf, 9);
  const percent = set ? set.usageBps / 100 : null;
  const [text, setText] = useState<string | null>(null);
  const [status, ok] = STATUS[goal.status];

  const update = (usageBps: number, date: string) => store.edit((p) => ({ ...p, target: date >= p.asOf ? { usageBps, postedBy: date } : p.target }));
  const type = (value: string) => {
    setText(value);
    const n = Number(value);
    if (value.trim() && Number.isFinite(n) && n >= 0 && n <= 100) update(Math.round(n * 100), postedBy);
  };

  const byCard = Object.fromEntries(profile.cards.map((c) => [c.id, goal.schedule.filter((p) => p.cardId === c.id).reduce((a, p) => a + BigInt(p.amount), 0n).toString()]));
  const scheduled = goal.schedule.reduce((a, p) => a + BigInt(p.amount), 0n);
  const lastStart = goal.schedule.map((p) => p.initiateOn).sort().at(-1);
  const lastPost = goal.schedule.map((p) => p.postOn).sort().at(-1);

  return (
    <SimulatorFrame title="Set a utilisation goal" sub="Choose the share of your credit limit you’d like to use." back>
      <div className="grid stretch" id="what">
        <div className="box">
          <div className="between">
            <h2>Target utilisation</h2>
            <div className="ico" aria-hidden="true"><Target size={22} /></div>
          </div>
          <div className="big">{percent === null ? "—" : `${percent}%`}</div>
          <Slider label="Target utilisation" value={percent ?? 0} min={0} max={100} onChange={(v) => { setText(null); update(v * 100, postedBy); }} valueText={percent === null ? "No target chosen" : `${percent}%`} />
          <div className="between sm"><span>0%</span><span>100%</span></div>
          <div className="two top phoneStack">
            <TextField
              label="Exact target"
              value={text ?? (percent === null ? "" : String(percent))}
              onChange={type}
              inputMode="decimal"
              suffix="%"
              placeholder="Percentage"
              error={text !== null && text !== "" && !(Number(text) >= 0 && Number(text) <= 100) ? "Use 0 to 100" : null}
            />
            <DateField label="Payments posted by" value={postedBy} min={profile.asOf} onChange={(v) => v && set && update(set.usageBps, v)} hint={set ? undefined : "Choose a percentage first."} />
          </div>
          <div className="line">
            <Line label="Current balance" value={rupees(usage.balance)} />
            <Line label="Target balance" value={set && goal.status !== "blocked" ? rupees(goal.allowedBalance) : "—"} />
            <Line label="Total credit limit" value={rupees(usage.limit)} />
          </div>
        </div>
        <div className="stack">
          <div className="box dark">
            <Waves />
            <span className={ok ? "pill" : "pill warn"}>{status}</span>
            {goal.status === "no_target" ? (
              <>
                <h2 className="top">Choose a target to see what it takes.</h2>
                <p className="mt">There is no required percentage. 20% is only a common example, not a threshold.</p>
              </>
            ) : goal.status === "blocked" ? (
              <h2 className="top">{goal.messages.join(" ")}</h2>
            ) : (
              <>
                <div className="big top">{rupees(goal.schedule.length ? scheduled : goal.required)}</div>
                <p className="mt">
                  {lastStart
                    ? `Total to pay${goal.schedule.some((p) => p.initiateOn !== lastStart) ? " by" : " on"} ${day(lastStart)}${lastStart >= result.capacity.settleOn ? ", after salary" : ""}.`
                    : goal.required === "0"
                      ? "Nothing more needs paying to reach this figure."
                      : "Needed to reach this target."}
                </p>
                {goal.schedule.length > 0 && <div className="line"><SplitColumns cards={profile.cards} byCard={byCard} /></div>}
                {lastPost && <p className="line">Estimated posting on {day(lastPost)} with a {profile.postingLagDays === 1 ? "one-day" : plural(profile.postingLagDays, "day")} delay.</p>}
              </>
            )}
          </div>
          {set && goal.status !== "blocked" && (
            <Notice tone={ok ? "good" : "warn"} role="status">
              {goal.status === "feasible"
                ? `The projection covers the minimums and keeps your ${rupees(profile.reserve)} reserve intact.${goal.earliestPosting ? ` Earliest posting: ${day(goal.earliestPosting)}.` : ""}`
                : goal.messages.slice(2).filter((m) => !m.startsWith("A posted balance")).join(" ")}
              {goal.bestBpsByDate !== null && goal.status !== "infeasible" ? ` About ${goal.bestBpsByDate / 100}% is reachable by ${day(goal.postedBy)}.` : ""}
            </Notice>
          )}
          {goal.status === "feasible" && goal.schedule.length > 0 && <button type="button" className="btn out" onClick={save.show}>Save this goal plan</button>}
          {set && <button type="button" className="link" onClick={() => { setText(null); store.edit((p) => ({ ...p, target: null })); }}>Remove goal</button>}
        </div>
      </div>
      <div className="top"><Link href="/simulator" className="btn">Compare options <Arrow /></Link></div>
      <SavePlanDialog
        open={save.open}
        onClose={save.close}
        profile={profile}
        schedule="target"
        defaultLabel={`${percent}% utilisation by ${day(postedBy)}`}
        total={scheduled.toString()}
        count={goal.schedule.length}
        conditional={goal.schedule.some((p) => p.initiateOn >= result.capacity.settleOn)}
      />
    </SimulatorFrame>
  );
}
