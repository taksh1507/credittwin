"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { scoreSummary } from "@/domain/scores";
import { api, type PlanDetail } from "@/client/api";
import { Track, Waves } from "@/components/ui/art";
import { ScoreChart } from "@/components/ui/charts";
import { fullDay, plural, rupees, usageShare, usageText } from "@/components/ui/format";
import { Arrow, ErrorBox, Line, Notice, PageHead, Skeleton } from "@/components/ui/ui";
import { useStore } from "@/client/store";

function useLatestPlan() {
  const { plans, expire } = useStore();
  const latest = [...plans].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  const [plan, setPlan] = useState<PlanDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const id = latest?.id ?? null;
  const stamp = latest?.observations ?? 0;
  useEffect(() => {
    if (!id) return;
    let live = true;
    api.plan(id).then(
      (p) => {
        if (!live) return;
        setPlan(p);
        setError(null);
      },
      (e) => live && (e.status === 401 ? expire() : setError(e.message)),
    );
    return () => {
      live = false;
    };
  }, [id, stamp, attempt, expire]);
  return { latest, plan: plan && plan.id === id ? plan : null, setPlan, error, retry: () => setAttempt((n) => n + 1) };
}

export function Progress() {
  const store = useStore();
  const { latest: summary, plan, error, retry } = useLatestPlan();
  if (store.booting) return <div className="top"><Skeleton /></div>;
  const { latest, change, ordered } = scoreSummary(store.scores);
  const usage = plan?.progress.usage;
  const rows = plan && usage
    ? ([
        ["Starting usage", usage.original],
        ["Projected after first payment", plan.result.path?.snapshot.usage ?? usage.original],
        ["Projected after full plan", usage.projected],
      ] as const)
    : [];
  const observed = usage?.observed;

  return (
    <>
      <PageHead title="Your progress" sub="Compare actual report entries with your plan." action={<Link href="/progress/score" className="btn">Add score <Plus size={17} aria-hidden="true" /></Link>} />
      <div className="foundation">
        <div className="box dark">
          <Waves />
          <div className="between">
            <div className="label">CIBIL score history</div>
            <span className="pill">{store.dataSet === "demo" ? "Sample entries" : "Manual entries"}</span>
          </div>
          {latest ? (
            <>
              <div className="big mt">{latest.score}</div>
              <p className="mt">{fullDay(latest.reportDate)} · {change}</p>
              <ScoreChart entries={ordered} />
            </>
          ) : (
            <>
              <h2 className="top">No score entries yet</h2>
              <p className="mt">That’s fine. Your plan works without one. Add a dated report entry to start a history.</p>
            </>
          )}
          <Link href="/progress/score" className="link">Add score entry <Plus size={16} aria-hidden="true" /></Link>
        </div>
        <div className="box">
          <div className="between">
            <h2>Plan vs statement</h2>
            <span className="tag">{observed ? "Observed" : "Pending"}</span>
          </div>
          {error ? (
            <div className="top"><ErrorBox message={error} retry={retry} /></div>
          ) : !summary ? (
            <>
              <p className="top">Save a plan to compare it with your next statement.</p>
              <div className="top"><Link href="/plan" className="btn full">Open your plan</Link></div>
            </>
          ) : !plan || !usage ? (
            <div className="top"><Skeleton /></div>
          ) : (
            <>
              <div className="top"><div className="label">Card utilisation</div></div>
              <div className="top">
                {rows.map(([label, u]) => (
                  <div key={label}>
                    <Line label={label} value={usageText(u)} />
                    <Track share={usageShare(u)} label={`${label}: ${usageText(u)}`} />
                  </div>
                ))}
                <Line label="Latest statement" value={observed ? `${usageText(observed)} on ${fullDay(usage.observedOn!)}` : "Not entered"} />
              </div>
              <div className="top"><Link href="/progress/statements" className="btn full">Check statements <Arrow /></Link></div>
            </>
          )}
        </div>
        <div className="top">
          <Notice tone="tip">A change in your score can have several causes. The chart shows entries you recorded, without attributing changes to this plan.</Notice>
        </div>
        <div className="top">
          {summary && (
            <div className="box">
              <div className="between">
                <h2>{summary.label}</h2>
                <Link href={`/plans/${summary.id}`} className="link">Checklist <Arrow /></Link>
              </div>
              <p className="mt">
                Saved with {summary.delayDays > 0 ? `salary ${plural(summary.delayDays, "day")} late` : "salary on time"}
                {summary.expensePaise !== "0" ? ` and a ${rupees(summary.expensePaise)} extra expense` : ""}.
              </p>
              <p className="mt">
                {summary.actionsPaid} of {summary.actionCount} payments marked paid ({rupees(summary.paidPaise)}).
                {summary.actionsPaid > 0 && BigInt(summary.postedPaise) >= BigInt(summary.paidPaise) ? " Posting recorded." : " Posting still needs confirmation."}
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
