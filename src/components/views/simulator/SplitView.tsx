"use client";

import { useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { sameSplit, standardSplits, withSplit, withStress, type WireSplit } from "@/domain/scenario";
import type { WireProfile } from "@/domain/schema";
import { Guard } from "@/components/Guard";
import { Waves } from "@/components/ui/art";
import { MoneyField, Slider } from "@/components/ui/fields";
import { labelOf, plural, rupees } from "@/components/ui/format";
import { ErrorBox, Notice } from "@/components/ui/ui";
import { useStore, type Workspace } from "@/client/store";
import { useSim, type Sim } from "@/client/useSim";
import { scenarioText, shortToday, SplitColumns } from "../shared";
import { SimulatorFrame } from "./Frame";

export function SplitView() {
  return (
    <Guard>
      {(profile, _result, ws) => (
        <SimulatorFrame title="Split your payment" sub="Keep the same total and cover both minimums with one split." back>
          {profile.cards.length < 2 ? (
            <div className="box"><h2>One card, one split</h2><p className="mt">With a single card the whole budget goes to it. Change the amount under Compare.</p></div>
          ) : profile.draft.total === "0" ? (
            <div className="box"><h2>Nothing to split yet</h2><p className="mt">Set a budget under Compare first.</p></div>
          ) : (
            <Editor profile={profile} ws={ws} />
          )}
        </SimulatorFrame>
      )}
    </Guard>
  );
}

function Editor({ profile, ws }: { profile: WireProfile; ws: Workspace }) {
  const store = useStore();
  const [onTime, setOnTime] = useState(false);
  const [used, setUsed] = useState<WireSplit | null>(null);
  const total = BigInt(profile.draft.total);
  const ids = profile.cards.map((c) => c.id);
  const byCard = (ws.splitTrial ?? profile.draft.byCard) as WireSplit;
  // The split is always checked against the harsher case, so it holds for the plan it is applied to.
  const checked = profile.stress.delayDays || ws.testDelay;
  const delay = onTime ? 0 : checked;
  const trial = withStress(withSplit(profile, byCard), checked);
  const sim = useSim(trial, store.expire);
  const result = sim.result;

  const two = profile.cards.length === 2;
  const [a, b] = profile.cards;
  const owed = (id: string) => BigInt(profile.cards.find((c) => c.id === id)!.current);
  const entered = ids.reduce((t, id) => t + BigInt(byCard[id] ?? "0"), 0n);
  const set = (next: WireSplit) => {
    setUsed(null);
    store.patch({ splitTrial: next });
  };
  const setFirst = (value: bigint) => {
    const low = total > owed(b.id) ? total - owed(b.id) : 0n;
    const high = total < owed(a.id) ? total : owed(a.id);
    const first = value < low ? low : value > high ? high : value;
    set({ [a.id]: first.toString(), [b.id]: (total - first).toString() });
  };
  const share = total > 0n ? Number((BigInt(byCard[a.id] ?? "0") * 100n) / total) : 0;

  const repair = result?.repair;
  const proposal = repair?.status === "fix" && repair.proposed ? (repair.proposed.byCard as WireSplit) : null;
  const standard = standardSplits(trial, profile.draft.total);

  const applySplit = (next: WireSplit) => {
    store.apply((p) => withSplit(p, next), { splitTrial: null });
    setUsed(next);
  };

  // The message is worded from the plan as it now stands, and goes once the split is changed again.
  const applied = used && sameSplit(used, profile.draft.byCard as WireSplit, ids) ? used : null;

  return (
    <>
      <div className="box">
        <p><b>Current plan:</b> {scenarioText(profile)}.</p>
        <p className="mt"><b>Stress comparison:</b> {scenarioText(profile, checked)}. Splits are checked against this; using one does not change your salary date or expenses.</p>
      </div>
      <div className="grid stretch top" id="what">
        <div className="box">
          <div className="between">
            <h2>Today’s budget</h2>
            <span className="pill">Fixed total</span>
          </div>
          <div className="big mt">{rupees(total)}</div>
          {two ? (
            <>
              <div className="vs">
                <SplitColumns cards={profile.cards} byCard={byCard} />
                <Slider
                  label={`Amount paid to ${labelOf(profile.cards, a.id)}`}
                  tone="split"
                  value={Number(BigInt(byCard[a.id] ?? "0"))}
                  min={0}
                  max={Number(total)}
                  step={100}
                  onChange={(v) => setFirst(BigInt(v))}
                  valueText={`${rupees(byCard[a.id])} to ${labelOf(profile.cards, a.id)}, ${rupees(byCard[b.id])} to ${labelOf(profile.cards, b.id)}`}
                />
              </div>
              <div className="between sm">
                <span>≈{share}% to {a.id}</span>
                <span>≈{100 - share}% to {b.id}</span>
              </div>
              <div className="two mt">
                <MoneyField label={`${labelOf(profile.cards, a.id)} amount`} value={byCard[a.id] ?? "0"} onChange={(v) => v !== null && setFirst(BigInt(v))} />
                <MoneyField label={`${labelOf(profile.cards, b.id)} amount`} value={byCard[b.id] ?? "0"} onChange={(v) => v !== null && setFirst(total - BigInt(v))} />
              </div>
            </>
          ) : (
            <div className="two mt">
              {profile.cards.map((c) => (
                <MoneyField key={c.id} label={`${labelOf(profile.cards, c.id)} amount`} value={byCard[c.id] ?? "0"} onChange={(v) => v !== null && set({ ...byCard, [c.id]: v })} />
              ))}
            </div>
          )}
          {entered !== total && (
            <div className="top"><Notice tone="warn" role="alert">The cards add up to {rupees(entered)}. Make them total {rupees(total)}.</Notice></div>
          )}
          {sim.error && <div className="top"><ErrorBox message={Object.values(sim.error.fields)[0] ?? sim.error.message} /></div>}
          <div className="line">
            {result && profile.cards.map((c) => {
              const short = shortToday(result.candidate, c.id);
              return (
                <div className="between item" key={c.id}>
                  <span className="sm">{labelOf(profile.cards, c.id)} minimum · {rupees(c.minimumDue)}</span>
                  <b className={short === "0" ? "green" : "red"}>{short === null ? "Unknown" : short === "0" ? "Covered" : `${rupees(short)} short today`}</b>
                </div>
              );
            })}
          </div>
          {standard && !sameSplit(standard.balance, byCard, ids) && <button type="button" className="link" onClick={() => set(standard.balance)}>Even out usage instead</button>}
        </div>
        <div className="stack">
          <div className="box dark">
            <Waves />
            <div className="row">
              <div className="ico" aria-hidden="true"><ArrowLeftRight size={22} /></div>
              <div className="label">Smallest change</div>
            </div>
            {proposal && repair && sim.current ? (
              <>
                <div className="big top">Move <span className="limeTxt">{rupees(repair.moved)}</span></div>
                {repair.transfers[0] && <h2 className="mt">from {labelOf(profile.cards, repair.transfers[0].from)} to {labelOf(profile.cards, repair.transfers[0].to)}</h2>}
                <p className="mt">With this split every minimum is covered or safely scheduled. Your total stays at {rupees(total)}.</p>
                <div className="line"><SplitColumns cards={profile.cards} byCard={proposal} /></div>
                <div className="top"><button type="button" className="btn lime full" onClick={() => applySplit(proposal)}>Use this split</button></div>
              </>
            ) : (
              <>
                <h2 className="top">
                  {!result || !sim.current ? "Checking this split…" : repair?.status === "not_needed" ? "No money needs to move." : "Moving money alone can’t fix this."}
                </h2>
                {result && sim.current && <p className="mt">{repair?.explanation.join(" ")}</p>}
                {result && sim.current && repair?.status === "not_needed" && !sameSplit(byCard, profile.draft.byCard as WireSplit, ids) && (
                  <div className="top"><button type="button" className="btn lime full" onClick={() => applySplit(byCard)}>Use this split</button></div>
                )}
              </>
            )}
          </div>
          {applied && (
            <div className="stack gap" role="status">
              <Notice>Now using {ids.map((id) => rupees(applied[id] ?? "0")).join(" + ")}. Current plan: {scenarioText(profile)}.</Notice>
              <button type="button" className="btn out mini" onClick={() => { store.undo(); setUsed(null); }}>Undo</button>
            </div>
          )}
          {ws.splitTrial && !applied && <button type="button" className="btn out" onClick={() => store.patch({ splitTrial: null })}>Back to my split</button>}
        </div>
      </div>
      {two && standard && <Outcomes profile={profile} delay={delay} checked={checked} concentrate={standard.concentrate} chosen={proposal ?? byCard} onTime={onTime} toggle={() => setOnTime(!onTime)} />}
    </>
  );
}

function Outcomes(props: { profile: WireProfile; delay: number; checked: number; concentrate: WireSplit; chosen: WireSplit; onTime: boolean; toggle: () => void }) {
  const { profile, delay } = props;
  const { expire } = useStore();
  const left = useSim(withStress(withSplit(profile, props.concentrate), delay), expire);
  const right = useSim(withStress(withSplit(profile, props.chosen), delay), expire);
  const first = profile.cards.find((c) => props.concentrate[c.id] !== "0") ?? profile.cards[0];

  return (
    <div className="box top">
      <div className="between wrapline">
        <h2>Same {rupees(profile.draft.total)}. Different outcomes.</h2>
        <button type="button" className={props.onTime ? "btn out mini" : "btn out mini warn"} aria-pressed={!props.onTime} onClick={props.toggle}>
          {props.onTime ? "Comparing: salary on time" : `Comparing: salary ${plural(props.checked, "day")} late`}
        </button>
      </div>
      <div className="two top phoneStack">
        <Outcome title={`All to ${labelOf(profile.cards, first.id)}`} sim={left} reserve={profile.reserve as string} />
        <Outcome title={profile.cards.map((c) => rupees(props.chosen[c.id] ?? "0")).join(" + ")} sim={right} reserve={profile.reserve as string} />
      </div>
    </div>
  );
}

function Outcome({ title, sim, reserve }: { title: string; sim: Sim; reserve: string }) {
  const path = sim.result && sim.current ? sim.result.candidate : null;
  if (!path) return <div className="panel"><b>{title}</b><p className="mt">{sim.error ? sim.error.message : "Calculating…"}</p></div>;
  const gap = BigInt(reserve) - BigInt(path.cash.lowest);
  const missed = path.minimums.some((m) => m.status === "late" || m.status === "unfunded");
  const safe = gap <= 0n && !missed;
  return (
    <div className={safe ? "panel soft" : "panel"}>
      <div className="between">
        <b>{title}</b>
        <span className={safe ? "pill" : "pill warn"}>{safe ? "Covered" : missed ? "Minimum missed" : `${rupees(gap)} gap`}</span>
      </div>
      <p className="mt">
        {safe
          ? `Every minimum is met. Your ${rupees(reserve)} reserve stays intact.`
          : missed
            ? "A minimum cannot be funded by its due date."
            : `The remaining minimum uses ${rupees(gap)} of your reserve.`}
      </p>
    </div>
  );
}
