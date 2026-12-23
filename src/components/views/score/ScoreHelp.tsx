"use client";

// Why the plan matters for credit health, in the person's own figures. It never predicts a score.
import Link from "next/link";
import type { WireProfile } from "@/domain/schema";
import type { Result } from "@/client/api";
import { day, labelOf, rupees, usageText } from "@/components/ui/format";
import { Line, Notice } from "@/components/ui/ui";

export function ScoreHelp({ profile, result }: { profile: WireProfile; result: Result }) {
  const dues = profile.cards.filter((c) => c.minimumDue && c.minimumDue !== "0" && c.dueOn);
  return (
    <section className="box top" aria-label="How this helps your score">
      <h2>How this helps your score</h2>
      <h3 className="top">1. Pay on time</h3>
      <p className="mt">A missed due date can stay on your credit report. Cover at least the minimum by each date.</p>
      {dues.map((c) => (
        <Line key={c.id} label={`${labelOf(profile.cards, c.id)} minimum`} value={`${rupees(c.minimumDue)} by ${day(c.dueOn!)}`} />
      ))}
      <h3 className="top">2. Use less of your limit</h3>
      <p className="mt">Lower balances against your limits are generally better for credit health.</p>
      <Line label="Using now" value={usageText(result.health.usage)} />
      <Line label="After the planned payments post" value={usageText(result.cycle.final.usage)} />
      <h3 className="top">3. Check your next report</h3>
      <p className="mt">
        <Link href="/progress/score" className="link">Record the score</Link> from your next report and compare it with your earlier entries.
      </p>
      <div className="top">
        <Notice tone="tip">No one can tell you how many points this adds, or whether your score will change. Paying only the minimum can still leave interest due.</Notice>
      </div>
    </section>
  );
}
