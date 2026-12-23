"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { scoreSummary } from "@/domain/scores";
import { ScoreGauge, Waves } from "@/components/ui/art";
import { fullDay } from "@/components/ui/format";
import { Notice, Skeleton } from "@/components/ui/ui";
import { useStore } from "@/client/store";
import { ScoreForm } from "./ScoreForm";
import { scorePill } from "@/components/views/shared";

export function ScoreBaseline() {
  const { booting, dataSet, scores, startPersonal } = useStore();
  const router = useRouter();
  const [typed, setTyped] = useState<number | null>(null);

  useEffect(() => {
    if (!booting && !dataSet) startPersonal();
  }, [booting, dataSet, startPersonal]);
  if (booting || !dataSet) return <div className="wrap top"><Skeleton /></div>;

  const next = dataSet === "demo" ? "/health" : "/start?step=1";
  const { latest } = scoreSummary(scores);
  const shown = typed ?? latest?.score ?? null;

  return (
    <div className="wrap page">
      <div className="foundation top">
        <div className="stack">
          <div className="box scoreboard dark">
            <Waves />
            <div className="between">
              <div className="label">CIBIL score</div>
              <span className="pill">
                <Pencil size={14} aria-hidden="true" />
                {typed !== null ? "Not saved yet" : scorePill(dataSet, !!latest)}
              </span>
            </div>
            <ScoreGauge score={shown} caption={typed !== null ? "Your report" : latest ? fullDay(latest.reportDate) : "Not entered"} />
          </div>
          <Notice tone="tip">No score yet? You can still check your utilisation and payment dates.</Notice>
        </div>
        <div className="box movetop">
          <div className="label">Optional starting point</div>
          <h1 className="creditTitle">Know your score?</h1>
          <p className="mt">Add a starting point for comparison. CreditTwin won’t fetch your report.</p>
          <ScoreForm
            dataSet={dataSet}
            submitLabel="Continue"
            secondary={<Link href={next} className="link">Skip for now</Link>}
            onTyped={setTyped}
            onSaved={() => router.push(next)}
          />
        </div>
      </div>
    </div>
  );
}
