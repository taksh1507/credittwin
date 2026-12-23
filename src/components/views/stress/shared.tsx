"use client";

// The starting allocation the stress screens test, their tabs, and the replay helpers they share.
import Link from "next/link";
import { Activity, CircleDollarSign, Clock } from "lucide-react";
import type { ReactNode } from "react";
import { standardSplits, withSplit, withStress } from "@/domain/scenario";
import type { WireProfile } from "@/domain/schema";
import type { WirePath } from "@/client/api";
import { Guard } from "@/components/Guard";
import { labelOf, rupees } from "@/components/ui/format";
import { OutArrow, PageHead, Tabs } from "@/components/ui/ui";
import { useStore, type Workspace } from "@/client/store";

const TABS = [
  { href: "/stress", label: "Overview", icon: <Activity size={17} aria-hidden="true" /> },
  { href: "/stress/salary", label: "Late salary", icon: <Clock size={17} aria-hidden="true" /> },
  { href: "/stress/expense", label: "Extra expense", icon: <CircleDollarSign size={17} aria-hidden="true" /> },
];

export interface Base {
  /** The active plan, or its whole budget on one card. */
  profile: WireProfile;
  name: string;
  concentrated: boolean;
}

export function stressBase(active: WireProfile, ws: Workspace): Base {
  const splits = ws.stressBase === "concentrate" && active.cards.length > 1 && active.draft.total !== "0" ? standardSplits(active, active.draft.total) : null;
  if (!splits) return { profile: active, name: "Your plan", concentrated: false };
  return { profile: withSplit(active, splits.concentrate), name: `All to ${labelOf(active.cards, splits.firstCardId)}`, concentrated: true };
}

/** Each disruption is tested on its own. */
export const calm = (p: WireProfile) => withStress(p, 0);

export function StressFrame(props: { title: string; sub: (base: Base) => string; back?: boolean; children: (base: Base, ws: Workspace) => ReactNode }) {
  return (
    <Guard>
      {(active, _result, ws) => {
        const base = stressBase(active, ws);
        return (
          <>
            <PageHead title={props.title} sub={props.sub(base)} action={<Link href="/plan" className="btn out">{props.back ? "Back to plan" : "View plan"} <OutArrow /></Link>} />
            <Tabs label="Stress tests" items={TABS} />
            <BaseChoice active={active} ws={ws} />
            {props.children(base, ws)}
          </>
        );
      }}
    </Guard>
  );
}

function BaseChoice({ active, ws }: { active: WireProfile; ws: Workspace }) {
  const { patch } = useStore();
  if (active.cards.length < 2 || active.draft.total === "0") return null;
  const splits = standardSplits(active, active.draft.total);
  if (!splits) return null;
  const option = (value: Workspace["stressBase"], label: string) => (
    <button type="button" aria-pressed={ws.stressBase === value} onClick={() => patch({ stressBase: value })}>{label}</button>
  );
  return (
    <div className="row seg basechoice" role="group" aria-label="Allocation being tested">
      <small>Testing:</small>
      {option("plan", `Your plan (${active.cards.map((c) => rupees(active.draft.byCard[c.id] ?? "0")).join(" + ")})`)}
      {option("concentrate", `All to ${labelOf(active.cards, splits.firstCardId)}`)}
    </div>
  );
}

/** Dated balances up to and including the delayed income, before later card payments. */
export function balancePoints(path: WirePath, until?: string) {
  const rows = until ? path.rows.filter((r) => r.date <= until) : path.rows;
  return rows.map((r) => ({ date: r.date, balance: r.balance }));
}
