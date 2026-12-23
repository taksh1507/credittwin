"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, FileCheck, Plus, Split, TriangleAlert, Wallet, Pencil, ArrowUpRight } from "lucide-react";
import type { WireProfile } from "@/domain/schema";
import { scoreSummary } from "@/domain/scores";
import type { Result } from "@/client/api";
import { Guard } from "@/components/Guard";
import { Waves } from "@/components/ui/art";
import { fullDay, labelOf, plural, rupees, usageText } from "@/components/ui/format";
import { Arrow, Notice, PageHead, RowLink } from "@/components/ui/ui";
import { useStore } from "@/client/store";
import { ScoreHelp } from "@/components/views/score/ScoreHelp";
import { dueRange, ScoreBoard, uncovered, UsageFacts } from "@/components/views/shared";

export function Health() {
  return <Guard>{(profile, result) => <HealthView profile={profile} result={result} />}</Guard>;
}

function HealthView({ profile, result }: { profile: WireProfile; result: Result }) {
  const store = useStore();
  const router = useRouter();
  const { latest } = scoreSummary(store.scores);
  const edit = store.dataSet === "personal" ? "/start?step=1" : null;
  const sample = async () => {
    await store.loadDemo();
    router.push("/simulator/split");
  };

  const after = result.candidate.snapshot.usage;
  const overdue = profile.cards.reduce((a, c) => a + BigInt(c.overdue ?? "0"), 0n);
  const missed = uncovered(result.candidate);
  const dues = profile.cards.filter((c) => c.minimumDue !== null && c.minimumDue !== "0" && c.dueOn);
  const minimumTotal = result.health.minimums;
  const second = profile.cards[1];
  const demo = store.dataSet === "demo";

  return (
    <>
      <PageHead
        title="Credit health"
        sub={`${fullDay(profile.asOf)} · Based on the details you entered`}
        action={edit ? <Link href={edit} className="btn out">Edit details <Pencil size={16} aria-hidden="true" /></Link> : undefined}
      />
      <div className="foundation">
        {latest ? (
          <ScoreBoard
            entries={store.scores}
            dataSet={store.dataSet}
            footer={
              <div className="line between">
                <small>Entered from a report</small>
                <Link href="/progress/score" className="link">Add score <Plus size={16} aria-hidden="true" /></Link>
              </div>
            }
          />
        ) : (
          <div className="box dark">
            <Waves />
            <div className="between">
              <div className="label">Credit score</div>
              <span className="pill">Optional</span>
            </div>
            <div className="top"><div className="ico" aria-hidden="true"><Plus size={24} /></div></div>
            <h2 className="top">No score on file</h2>
            <p className="mt">Use your cards and bills to plan now. Add a dated entry whenever a report becomes available.</p>
            <div className="top"><Link href="/progress/score" className="btn lime">Add a score <Arrow /></Link></div>
          </div>
        )}
        <div className="box brief">
          <div>
            <div className="between">
              <div className="label">Where to start</div>
              <span className="tag">{plural(profile.cards.length, "card")}</span>
            </div>
            <UsageFacts result={result} />
          </div>
          <div className="plate">
            {overdue > 0n ? (
              <Notice tone="warn">{rupees(overdue)} is already overdue. Pay that before anything else.</Notice>
            ) : missed.length > 0 ? (
              <Notice tone="warn">
                {missed.map((m) => labelOf(profile.cards, m.cardId)).join(" and ")}: a minimum is not funded by its due date in this plan. Check the dates and contact the issuer if it cannot be met.
              </Notice>
            ) : profile.draft.total !== "0" ? (
              <Notice>
                A {rupees(profile.draft.total)} payment would bring usage to <b>{usageText(after)}</b> once it posts, assuming no new spending.
              </Notice>
            ) : (
              <Notice tone="tip">No early payment fits this plan yet. Check what comes in and goes out before your due dates.</Notice>
            )}
          </div>
          <div className="row top planlinks">
            <Link href="/plan" className="btn">See my plan <Arrow /></Link>
            <Link href="/health/utilisation" className="btn out">View cards <ArrowUpRight size={16} aria-hidden="true" /></Link>
          </div>
        </div>
      </div>
      <ScoreHelp profile={profile} result={result} />
      <div className="grid stretch top">
        <div className="box">
          <h2>What to check next</h2>
          <div className="mt">
            {overdue > 0n || missed.length > 0 ? (
              <RowLink href="/plan" tone="orange" icon={<TriangleAlert size={21} />} title="Deal with the missed payment first" note="See which amounts and dates are at risk." />
            ) : (
              <RowLink
                href="/plan"
                tone="blue"
                icon={<Wallet size={21} />}
                title={dues.length === 2 ? "Cover both minimums" : "Cover every minimum"}
                note={minimumTotal === null ? "Add every minimum due to check them." : `${rupees(minimumTotal)} in total${dues.length ? `, due ${dueRange(dues.map((c) => c.dueOn!))}` : ""}`}
              />
            )}
            <RowLink href="/stress" tone="orange" icon={<Activity size={21} />} title="Test your cash reserve" note="See what a late salary could change." />
            <RowLink href="/progress/statements" icon={<FileCheck size={21} />} title="Verify the plan" note="Compare your next statement with the plan." />
          </div>
        </div>
        <div className="box dark">
          <Waves />
          <div className="label">{demo ? "Try the ₹1 challenge" : "Labelled example"}</div>
          <h2 className="featuretext top">
            Same budget.
            <br /> Two different outcomes.
          </h2>
          <p className="mt">
            {demo && second ? `See how one rupee affects the minimum due on ${labelOf(profile.cards, second.id)}.` : "See in the sample how one rupee can decide whether a minimum is covered."}
          </p>
          <div className="top">
            {demo ? (
              <Link href="/simulator/split" className="btn lime">Compare splits <Split size={17} aria-hidden="true" /></Link>
            ) : (
              <button type="button" className="btn lime" onClick={sample}>Open the sample ₹1 example <Arrow /></button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
