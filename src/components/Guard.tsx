"use client";

// Gate for screens that need a calculated plan, and the strip that names any active trial or scenario.
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import type { WireProfile } from "@/domain/schema";
import { withoutExpense, withoutShocks, withStress } from "@/domain/scenario";
import type { Result } from "@/client/api";
import { Arrow, ErrorBox, Skeleton } from "@/components/ui/ui";
import { plural, rupees } from "@/components/ui/format";
import { useStore, type Workspace } from "@/client/store";

function NoProfile({ title = "Start with your details" }: { title?: string }) {
  const store = useStore();
  const router = useRouter();
  return (
    <section className="box empty stack top">
      <h1>{title}</h1>
      <p>Add your cash, bills and cards to see a plan, or look around with a fictional example.</p>
      <div className="row wrapline">
        <Link href={store.ws && !store.ws.ready ? "/start?step=1" : "/score"} className="btn" onClick={store.startPersonal}>
          Check my credit health <Arrow />
        </Link>
        <button type="button" className="btn out" onClick={async () => { await store.loadDemo(); router.refresh(); }}>Try demo</button>
      </div>
    </section>
  );
}

export function Guard({ children, scenario = true }: { children: (profile: WireProfile, result: Result, ws: Workspace) => ReactNode; scenario?: boolean }) {
  const { booting, profile, ws, sim } = useStore();
  if (booting) return <div className="top"><Skeleton label="Opening your session…" /></div>;
  if (!profile || !ws) return <NoProfile />;
  if (!sim.result)
    return <div className="top">{sim.error ? <Problem /> : <Skeleton />}</div>;
  return (
    <div className={sim.current ? "" : "stale"} aria-busy={!sim.current && !sim.error}>
      {sim.error && <div className="top"><Problem /></div>}
      {scenario && <ScenarioBar />}
      {children(profile, sim.result, ws)}
    </div>
  );
}

function Problem() {
  const { sim, undo, ws } = useStore();
  const invalid = sim.error?.status === 422;
  const detail = invalid ? Object.values(sim.error!.fields)[0] : null;
  return (
    <div className="stack gap">
      <ErrorBox
        message={invalid ? `${detail ?? sim.error!.message} Your entries are kept; figures shown are from the last valid inputs.` : sim.error!.message}
        retry={invalid ? undefined : sim.retry}
      />
      {invalid && !!ws?.history.length && <button type="button" className="btn out mini" onClick={undo}>Undo the last change</button>}
    </div>
  );
}

function ScenarioBar() {
  const { ws, apply, undo, resetPlan } = useStore();
  if (!ws) return null;
  const { delayDays, emergency } = ws.profile.stress;
  const changed = JSON.stringify(ws.profile.draft) !== JSON.stringify(ws.original.draft) || delayDays > 0 || emergency.amount !== "0";
  if (!changed) return null;
  const active = [delayDays > 0 ? `salary ${plural(delayDays, "day")} late` : "", emergency.amount !== "0" ? `${rupees(emergency.amount)} extra expense` : ""].filter(Boolean).join(" and ");
  return (
    <div className="scenariobar" role="status">
      <span>
        {active ? <><b>Active scenario:</b> {active}.</> : <><b>Trial changes</b> to your original plan.</>}
      </span>
      <span className="row gap wrapline">
        {delayDays > 0 && emergency.amount !== "0" && (
          <>
            <button type="button" className="btn out mini" onClick={() => apply((p) => withStress(p, 0))}>Remove salary delay</button>
            <button type="button" className="btn out mini" onClick={() => apply(withoutExpense)}>Remove extra expense</button>
          </>
        )}
        {active && <button type="button" className="btn out mini" onClick={() => apply(withoutShocks)}>Salary on time, no extra expense</button>}
        {ws.history.length > 0 && <button type="button" className="btn out mini" onClick={undo}>Undo</button>}
        <button type="button" className="btn out mini" onClick={resetPlan}>Reset to original</button>
      </span>
    </div>
  );
}
