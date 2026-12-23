"use client";

import { Pencil, Target } from "lucide-react";
import Link from "next/link";
import type { WireProfile } from "@/domain/schema";
import type { Result } from "@/client/api";
import { Guard } from "@/components/Guard";
import { CardChip, Scale, Track, Waves } from "@/components/ui/art";
import { day, labelOf, rupees, usageShare, usageText } from "@/components/ui/format";
import { Line, Notice, PageHead } from "@/components/ui/ui";
import { useStore } from "@/client/store";

export function Utilisation() {
  return <Guard>{(profile, result) => <View profile={profile} result={result} />}</Guard>;
}

function View({ profile, result }: { profile: WireProfile; result: Result }) {
  const { dataSet } = useStore();
  const usage = result.health.usage;
  const ok = usage.status === "ok";
  const groups = new Set(profile.cards.map((c) => c.limitGroup)).size;
  const free = ok ? BigInt(usage.limit!) - BigInt(usage.balance!) : 0n;
  const edit = dataSet === "personal" ? "/start?step=3" : null;
  const limits = profile.cards.length === 1 ? "One card" : groups === profile.cards.length ? `${groups === 2 ? "Two" : groups} separate limits` : "Shared limit counted once";

  return (
    <>
      <PageHead title="Credit utilisation" sub="How much of your available card credit you’re using." action={edit ? <Link href={edit} className="btn out">Edit cards <Pencil size={16} aria-hidden="true" /></Link> : undefined} />
      <div className="box dark">
        <Waves />
        <div className="between">
          <div className="label">Combined balances</div>
          <span className="pill">{limits}</span>
        </div>
        <div className="big mt">{usageText(usage)}</div>
        {ok ? (
          <>
            <p className="mt">{profile.cards.map((c) => rupees(c.current)).join(" + ")} across {rupees(usage.limit)} in limits.</p>
            <Scale share={usageShare(usage)} label={`${usageText(usage)} of the combined limit is used`} />
            <div className="between">
              <small>{rupees(usage.balance)} used</small>
              <small>{free >= 0n ? `${rupees(free)} available` : `${rupees(-free)} over the limit`}</small>
            </div>
          </>
        ) : (
          <p className="mt">{usage.messages.join(" ")}</p>
        )}
      </div>
      <div className="two top phoneStack">
        {profile.cards.map((c, i) => {
          const own = usage.perCard.find((u) => u.cardId === c.id);
          const shared = profile.cards.filter((x) => x.limitGroup === c.limitGroup).length > 1;
          const known = !!own && own.limit !== null && BigInt(own.limit) > 0n;
          const share = known ? { status: "ok", balance: own.balance, limit: own.limit } : { status: "blocked", balance: null, limit: null };
          return (
            <div className="box" key={c.id}>
              <div className="between">
                <div className="row">
                  <CardChip id={c.id} index={i} />
                  <h2>{labelOf(profile.cards, c.id)}</h2>
                </div>
                <div className="num">{shared ? "Shared" : usageText(share)}</div>
              </div>
              <Track share={usageShare(share)} label={shared ? "This card shares a limit" : `${usageText(share)} of this card’s limit is used`} />
              <Line label="Current balance" value={rupees(c.current)} />
              <Line label={shared ? "Shared credit limit" : "Individual credit limit"} value={c.limit === null ? "Not entered" : rupees(c.limit)} />
              <Line label="Minimum due" value={c.minimumDue === null ? "Not entered" : `${rupees(c.minimumDue)}${c.dueOn ? ` · ${day(c.dueOn)}` : ""}`} />
            </div>
          );
        })}
      </div>
      {ok && free < 0n && <div className="top"><Notice tone="warn">Your balances are above the combined limit. The issuer may charge over-limit fees, which are not modelled here.</Notice></div>}
      <div className="top between">
        <Link href="/health" className="link">Credit health</Link>
        <Link href="/simulator/goal" className="btn">Set a goal <Target size={16} aria-hidden="true" /></Link>
      </div>
    </>
  );
}
