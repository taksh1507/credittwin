"use client";

import Link from "next/link";
import { Banknote, Clock, RefreshCw, Send } from "lucide-react";
import type { WireProfile } from "@/domain/schema";
import type { Result } from "@/client/api";
import { Guard } from "@/components/Guard";
import { Track, Waves } from "@/components/ui/art";
import { DateField } from "@/components/ui/fields";
import { day, labelOf, plural, rupees, usageShare, usageText } from "@/components/ui/format";
import { Arrow, Notice } from "@/components/ui/ui";
import { useStore } from "@/client/store";
import { SimulatorFrame } from "./Frame";

export function TimingView() {
  return <Guard>{(profile, result) => <View profile={profile} result={result} />}</Guard>;
}

function View({ profile, result }: { profile: WireProfile; result: Result }) {
  const store = useStore();
  const timing = result.timing;
  const names = profile.cards.filter((c) => (profile.draft.byCard[c.id] ?? "0") !== "0").map((c) => labelOf(profile.cards, c.id)).join(" and ");
  const settle = result.capacity.settleOn;
  const post = result.candidate.snapshot.on;
  const relevant = timing.references.find((r) => r.on === timing.relevant);
  const update = relevant ?? timing.references.find((r) => r.on >= post);
  const unsure = timing.unresolved || timing.recommendation === "either";
  const waitUsage = relevant?.wait ?? timing.priorUsage;
  const earlyUsage = relevant?.early ?? result.candidate.snapshot.usage;
  const days = timing.cashRetained.days;

  const steps = [
    { on: profile.draft.initiateOn, Icon: Send, tone: "", title: "Start payment", note: names ? `${rupees(profile.draft.total)} to ${names}` : "No early payment planned" },
    { on: post, Icon: Banknote, tone: "blue", title: "Payment posts", note: "Estimated balance snapshot" },
    ...(update ? [{ on: update.processedBy, Icon: RefreshCw, tone: "orange", title: "Example update window", note: `The ${day(update.on)} balance may appear by this date.` }] : []),
  ];

  return (
    <SimulatorFrame title="Pay now or wait?" sub={`Compare ${rupees(profile.draft.total)}${names ? ` to ${names}` : ""} now with waiting until salary day.`} back>
      <div className="grid stretch" id="what">
        <div className="box">
          <h2>When is your credit review?</h2>
          <div className="top">
            <DateField
              label="Expected review date"
              value={profile.reviewOn ?? ""}
              min={profile.asOf}
              onChange={(v) => store.edit((p) => ({ ...p, reviewOn: v || null }))}
              hint={profile.reviewOn ? undefined : "Optional. Without a date, there is no shown benefit to paying early."}
            />
          </div>
          <div className="line">
            <h3>Estimated reporting timeline</h3>
            {steps.map(({ on, Icon, tone, title, note }) => (
              <div className="between item" key={title}>
                <div className="row">
                  <span className="day">{day(on)}</span>
                  <div className={`ico ${tone}`} aria-hidden="true"><Icon size={20} /></div>
                  <div>
                    <b>{title}</b>
                    <small>{note}</small>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <p className="note">Illustrative calendar (rules {timing.rulesVersion}), not re-checked against your lender.</p>
        </div>
        <div className="stack">
          <div className="box dark">
            <Waves />
            <div className="label">Estimated utilisation</div>
            <h2 className="top">{timing.headline}.</h2>
            {!unsure && (
              <div className="top">
                <div className="between mt"><b>Pay today</b><span className="num">{usageText(earlyUsage)}</span></div>
                <Track share={usageShare(earlyUsage)} tone="lime" label={`Paying today: ${usageText(earlyUsage)}`} />
                <div className="between mt"><b>Wait for salary</b><span className="num">{usageText(waitUsage)}</span></div>
                <Track share={usageShare(waitUsage)} tone="pale" label={`Waiting: ${usageText(waitUsage)}`} />
              </div>
            )}
            <p className="line">
              {days > 0 && profile.draft.total !== "0"
                ? `Waiting keeps ${rupees(profile.draft.total)} in your account for ${plural(days, "more day")} (until ${day(settle)}).`
                : "There is no early amount to hold back."}
            </p>
          </div>
          {unsure && <Notice tone="warn">Neither choice is safe to recommend until this is resolved: {timing.reasons[0]}</Notice>}
          <Notice tone={unsure ? "tip" : "good"}>Actual reporting dates vary by lender. A lower balance doesn’t guarantee a score change.</Notice>
          <details className="box">
            <summary><Clock size={17} aria-hidden="true" /><b>Why this answer</b></summary>
            <ul>{timing.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          </details>
        </div>
      </div>
      <div className="top"><Link href="/plan" className="btn">View payment plan <Arrow /></Link></div>
    </SimulatorFrame>
  );
}
