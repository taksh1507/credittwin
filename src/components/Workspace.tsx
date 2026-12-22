"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Loading } from "./Overview";
import { ScenarioBar } from "./ScenarioBar";
import { useStore } from "./state";
import { SummaryPanel } from "./SummaryPanel";
import { CompareTab } from "./tabs/CompareTab";
import { GoalTab } from "./tabs/GoalTab";
import { RepairTab } from "./tabs/RepairTab";
import { ScheduleTab, type ScheduleKind } from "./tabs/ScheduleTab";
import { StressTab } from "./tabs/StressTab";
import { TimingTab } from "./tabs/TimingTab";

const TABS = [
  ["compare", "Compare"],
  ["fix", "Fix"],
  ["goal", "Goal"],
  ["stress", "Stress test"],
  ["timing", "Timing"],
  ["schedule", "Schedule"],
] as const;

export function Workspace() {
  const { profile, result, current } = useStore();
  const params = useSearchParams();
  const router = useRouter();
  const [kind, setKind] = useState<ScheduleKind>("cycle");
  const requested = params.get("tab");
  const tab = TABS.some(([id]) => id === requested) ? requested! : "compare";
  const open = (id: string) => router.replace(`/plan?tab=${id}`, { scroll: false });
  const openSchedule = (k: ScheduleKind) => {
    setKind(k);
    open("schedule");
  };
  if (!profile || !result) return <Loading />;

  const onKey = (e: React.KeyboardEvent) => {
    const index = TABS.findIndex(([id]) => id === tab);
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = TABS[(index + step + TABS.length) % TABS.length][0];
    open(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>My action plan</h1>
          <p className="muted">{current ? "Calculated from your inputs on the server." : "Updating results…"}</p>
        </div>
      </div>
      <ScenarioBar />
      <div role="tablist" aria-label="Decision tools" className="tabs" onKeyDown={onKey}>
        {TABS.map(([id, label]) => (
          <button key={id} id={`tab-${id}`} role="tab" type="button" aria-selected={tab === id} aria-controls="tab-panel" tabIndex={tab === id ? 0 : -1} onClick={() => open(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="workspace">
        <SummaryPanel onSave={() => openSchedule(kind === "target" ? "cycle" : kind)} />
        <div id="tab-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="workspace-main">
          {tab === "compare" && <CompareTab />}
          {tab === "fix" && <RepairTab />}
          {tab === "goal" && <GoalTab onSave={() => openSchedule("target")} />}
          {tab === "stress" && <StressTab />}
          {tab === "timing" && <TimingTab />}
          {tab === "schedule" && <ScheduleTab kind={kind} onKind={setKind} />}
        </div>
      </div>
    </>
  );
}
