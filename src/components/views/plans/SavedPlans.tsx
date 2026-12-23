"use client";

import Link from "next/link";
import { useState } from "react";
import { Bookmark, FileCheck, Plus, Trash2 } from "lucide-react";
import { api, RequestError, type PlanSummary } from "@/client/api";
import { Waves } from "@/components/ui/art";
import { Modal } from "@/components/ui/fields";
import { day, fullDay, plural, rupees } from "@/components/ui/format";
import { Arrow, ErrorBox, Line, PageHead, Skeleton } from "@/components/ui/ui";
import { useStore } from "@/client/store";

export const savedOn = (iso: string) => fullDay(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso)));

function status(p: PlanSummary) {
  if (p.actionCount > 0 && p.actionsPaid === p.actionCount) return BigInt(p.postedPaise) >= BigInt(p.paidPaise) ? "Posted" : "All marked paid";
  return p.paidPaise !== "0" ? "In progress" : "Not started";
}

export function SavedPlans() {
  const store = useStore();
  const [removing, setRemoving] = useState<PlanSummary | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  if (store.booting) return <div className="top"><Skeleton /></div>;
  const plans = [...store.plans].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const remove = async () => {
    if (!removing) return;
    setFailure(null);
    try {
      await api.deletePlan(removing.id);
      await store.refreshPlans();
    } catch (e) {
      if ((e as RequestError).status === 401) store.expire();
      else setFailure((e as Error).message);
    }
    setRemoving(null);
  };

  return (
    <>
      <PageHead title="Saved plans" sub="Revisit your payment schedule and check what posted." action={<Link href="/plan" className="btn">New plan <Plus size={17} aria-hidden="true" /></Link>} />
      {failure && <ErrorBox message={failure} />}
      {plans.length === 0 ? (
        <div className="box empty stack">
          <h2>No saved plans yet</h2>
          <p>Save a plan to keep its schedule, mark payments and compare your statements later.</p>
          <div><Link href="/plan" className="btn">Create a plan <Arrow /></Link></div>
        </div>
      ) : (
        <div className="grid stretch">
          <div className="stack">
            {plans.map((p) => (
              <article className="box" key={p.id} aria-label={p.label}>
                <div className="between">
                  <div className="row">
                    <div className="ico" aria-hidden="true"><Bookmark size={21} /></div>
                    <h2 className="break">{p.label}</h2>
                  </div>
                  <span className="pill">{status(p)}</span>
                </div>
                <div className="big top">{rupees(p.totalPaise)}</div>
                <p className="mt">
                  Planned across {plural(p.cardCount, "card")} · Saved {savedOn(p.createdAt)}
                  {p.revision > 1 ? ` · Version ${p.revision}` : ""}
                  {p.delayDays > 0 ? ` · Salary ${plural(p.delayDays, "day")} late` : ""}
                  {p.expensePaise !== "0" ? ` · ${rupees(p.expensePaise)} extra expense` : ""}
                </p>
                <div className="line">
                  <Line label="Marked paid" value={rupees(p.paidPaise)} />
                  <Line label="Next payment" value={p.nextOn ? day(p.nextOn) : "None left"} />
                </div>
                <div className="top row">
                  <Link href={`/plans/${p.id}`} className="btn fill">Open plan <Arrow /></Link>
                  <button type="button" className="btn out" aria-label={`Delete ${p.label}`} onClick={() => setRemoving(p)}><Trash2 size={17} aria-hidden="true" /></button>
                </div>
              </article>
            ))}
          </div>
          <div className="box dark stack">
            <Waves />
            <div className="ico" aria-hidden="true"><FileCheck size={22} /></div>
            <h2>Check what changed</h2>
            <p>Compare the balances you expected with the amounts on your card statements.</p>
            <div><Link href="/progress/statements" className="btn lime">Check statements <Arrow /></Link></div>
          </div>
        </div>
      )}
      {plans.length > 0 && <div className="top hideD"><Link href="/plan" className="btn out full">New plan</Link></div>}
      <Modal open={removing !== null} title="Delete this plan?" onClose={() => setRemoving(null)}>
        <p>
          “{removing?.label}”, its payment records and any later versions of it will be permanently deleted. This cannot be undone.
        </p>
        <button type="button" className="btn danger" onClick={remove}>Delete plan</button>
      </Modal>
    </>
  );
}
