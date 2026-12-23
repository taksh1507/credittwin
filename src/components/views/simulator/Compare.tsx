"use client";

import { Pencil } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { addDays, formatDate } from "@/domain/date";
import { sameSplit, splitBudget, standardSplits, withSplit, withStress, type WireSplit } from "@/domain/scenario";
import type { WireProfile } from "@/domain/schema";
import type { Result } from "@/client/api";
import { Guard } from "@/components/Guard";
import { Modal, MoneyField } from "@/components/ui/fields";
import { labelOf, rupees, usageText } from "@/components/ui/format";
import { Arrow, ErrorBox, Line, Notice, Skeleton } from "@/components/ui/ui";
import { useStore, type Workspace } from "@/client/store";
import { useSim } from "@/client/useSim";
import { scenarioText, shortToday, SplitColumns } from "../shared";
import { SimulatorFrame } from "./Frame";

export function Compare() {
  return (
    <Guard>
      {(profile, result, ws) => (
        <SimulatorFrame title="Decision simulator" sub="Try two ways to use the same payment budget.">
          <View profile={profile} result={result} ws={ws} />
        </SimulatorFrame>
      )}
    </Guard>
  );
}

function View({ profile, result, ws }: { profile: WireProfile; result: Result; ws: Workspace }) {
  const [budget, setBudget] = useState(false);
  const total = profile.draft.total;
  const delay = profile.stress.delayDays || ws.testDelay;
  const splits = standardSplits(profile, total);
  const income = profile.events.find((e) => e.id === profile.stress.salaryEventId);

  if (profile.cards.length < 2)
    return <div className="box"><h2>One card, one split</h2><p className="mt">Comparing splits needs at least two cards. You can still test timing and set a goal.</p></div>;
  if (!splits)
    return <div className="box"><h2>Add your card limits</h2><p className="mt">Splits are compared against each card’s limit. Add the missing limits to use the simulator.</p></div>;

  const first = labelOf(profile.cards, splits.firstCardId);
  const yours = profile.draft.byCard as WireSplit;
  const ids = profile.cards.map((c) => c.id);
  const options = [
    { id: "concentrate", title: `All to ${first}`, split: splits.concentrate },
    { id: "balance", title: "Split the payment", split: splits.balance },
  ];
  if (total !== "0" && !options.some((o) => sameSplit(o.split, yours, ids))) options.push({ id: "yours", title: "Your split", split: yours });

  return (
    <>
      <div className="box">
        <div className="between">
          <div>
            <div className="label">Available today</div>
            <div className="num mt">{rupees(total)}</div>
          </div>
          <button type="button" className="btn out mini" onClick={() => setBudget(true)}>Edit budget <Pencil size={16} aria-hidden="true" /></button>
        </div>
        {total === "0" ? (
          <div className="top"><Notice tone="warn">Enter a budget to compare ways of paying it.</Notice></div>
        ) : income ? (
          <div className="top">
            <Notice tone="tip">
              Current plan: {scenarioText(profile)}. Stress comparison: {scenarioText(profile, delay)}. Each option is replayed under the comparison with the same budget, bills and posting delay.
            </Notice>
          </div>
        ) : null}
      </div>
      {total !== "0" && (
        <div className="two top phoneStack">
          {options.map((o) => <Option key={o.id} concentrated={o.id === "concentrate"} profile={profile} delay={delay} title={o.title} split={o.split} />)}
        </div>
      )}
      <div className="top between">
        <Link href="/simulator/split" className="link">Try the ₹1 challenge</Link>
        <Link href="/simulator/goal" className="link">Set a goal</Link>
      </div>
      {result.strategies.length > 0 && (
        <details className="box top">
          <summary><b>Other ways to split the whole bill</b></summary>
          {result.strategies.map((s) => (
            <Line
              key={s.id}
              label={`${s.label}: ${profile.cards.map((c) => `${labelOf(profile.cards, c.id)} ${rupees(s.split[c.id] ?? "0")}`).join(", ")}`}
              value={`${usageText(s.usage)} used`}
            />
          ))}
        </details>
      )}
      <Modal open={budget} title="Change today’s budget" onClose={() => setBudget(false)}>
        <Budget profile={profile} onDone={() => setBudget(false)} />
      </Modal>
    </>
  );
}

function Budget({ profile, onDone }: { profile: WireProfile; onDone: () => void }) {
  const { apply } = useStore();
  const [value, setValue] = useState<string | null>(profile.draft.total);
  const owed = profile.cards.reduce((a, c) => a + BigInt(c.current), 0n);
  const tooMuch = value !== null && BigInt(value) > owed;
  return (
    <form
      className="stack"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const byCard = value !== null && !tooMuch ? splitBudget(profile, value) : null;
        if (!byCard) return;
        apply((p) => withSplit(p, byCard), { splitTrial: null });
        onDone();
      }}
    >
      <MoneyField label="Amount to pay today" value={value} onChange={setValue} error={tooMuch ? `That is more than you owe (${rupees(owed)}).` : null} />
      <p>The new amount is split the way the suggestion splits it. You can undo it afterwards.</p>
      <button type="submit" className="btn" disabled={value === null || tooMuch}>Use this budget</button>
    </form>
  );
}

function Option({ profile, delay, title, split, concentrated }: { profile: WireProfile; delay: number; title: string; split: WireSplit; concentrated: boolean }) {
  const store = useStore();
  const router = useRouter();
  const sim = useSim(withStress(withSplit(profile, split), delay), store.expire);
  const result = sim.result;
  if (sim.error) return <div className="box"><h2>{title}</h2><div className="top"><ErrorBox message={sim.error.message} retry={sim.retry} /></div></div>;
  if (!result || !sim.current) return <div className="box"><h2>{title}</h2><div className="top"><Skeleton label={`Calculating ${title}`} /></div></div>;

  const path = result.candidate;
  const reserveUsed = BigInt(profile.reserve) - BigInt(path.cash.lowest);
  const late = path.minimums.filter((m) => m.status === "late" || m.status === "unfunded");
  const short = profile.cards.filter((c) => {
    const left = shortToday(path, c.id);
    return left !== null && left !== "0";
  });
  const focus = short[0] ?? profile.cards.at(-1)!;
  const left = shortToday(path, focus.id);
  const safe = reserveUsed <= 0n && late.length === 0;
  const chosen = sameSplit(split, profile.draft.byCard as WireSplit, profile.cards.map((c) => c.id));
  const income = profile.events.find((e) => e.id === profile.stress.salaryEventId);

  const use = () => {
    store.apply((p) => withStress(withSplit(p, split), delay), { splitTrial: null });
    router.push("/plan");
  };
  const seeDelay = () => {
    store.patch({ stressBase: concentrated && !chosen ? "concentrate" : "plan", testDelay: delay });
    router.push("/stress/salary");
  };

  return (
    <div className={safe ? "box rec" : "box"}>
      <div className="between">
        <h2>{title}</h2>
        <span className={safe ? "pill" : "pill warn"}>{late.length ? "Minimum missed" : reserveUsed > 0n ? "Reserve used" : "Reserve intact"}</span>
      </div>
      <SplitColumns cards={profile.cards} byCard={split} />
      <div className="line">
        <Line label={`${labelOf(profile.cards, focus.id)} minimum left`} value={rupees(left)} tone={left === "0" ? "green" : "red"} />
        <Line label="Lowest bank balance" value={rupees(path.cash.lowest)} tone={BigInt(path.cash.lowest) < 0n ? "red" : undefined} />
        <Line label="Projected utilisation" value={usageText(path.snapshot.usage)} />
      </div>
      <p className="note">
        {late.length
          ? "A minimum cannot be funded by its due date."
          : reserveUsed > 0n
            ? `The remaining minimum is paid from your reserve: ${rupees(reserveUsed)} of it.`
            : "Every minimum is met and the reserve stays intact."}
      </p>
      <div className="top">
        {safe ? (
          <button type="button" className="btn full" onClick={use}>Use this plan <Arrow /></button>
        ) : (
          <button type="button" className="btn out full" onClick={seeDelay}>See the delay</button>
        )}
      </div>
      {safe && income && delay > 0 && (
        <p className="note">
          {profile.stress.delayDays === delay ? "Using it keeps" : "Using it also adds"} a {delay}-day salary delay ({formatDate(addDays(income.on, delay))}) {profile.stress.delayDays === delay ? "in" : "to"} your current plan.
        </p>
      )}
    </div>
  );
}
