"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Activity, Banknote, CalendarClock, FileCheck, Home, Landmark, Wallet, Bookmark, SlidersHorizontal, ArrowUpRight } from "lucide-react";
import type { WireProfile } from "@/domain/schema";
import type { Result, WirePath } from "@/client/api";
import { Guard } from "@/components/Guard";
import { UsageGauge, Waves } from "@/components/ui/art";
import { day, fullDay, labelOf, rupees, usageShare, usageText } from "@/components/ui/format";
import { Arrow, Notice, PageHead, RowLink } from "@/components/ui/ui";
import { useStore } from "@/client/store";
import { SavePlanDialog, useSavePlan } from "./SavePlan";
import { ScoreHelp } from "@/components/views/score/ScoreHelp";
import { SplitColumns, uncovered } from "@/components/views/shared";

export function Plan() {
  return <Guard>{(profile, result) => <View profile={profile} result={result} />}</Guard>;
}

type Entry = { key: string; icon: ReactNode; tone: string; title: string; note: string; amount: bigint };

/** One line per event, with the card payments of the same day grouped together. */
function calendar(profile: WireProfile, path: WirePath): Entry[] {
  const out: Entry[] = [];
  const last = path.payments.map((p) => p.initiateOn).sort().at(-1);
  const rows = path.rows.filter((r) => r.type !== "opening" && (!last || r.date <= last));
  let round = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.type === "payment") {
      const group = [row];
      while (rows[i + 1]?.type === "payment" && rows[i + 1].date === row.date) group.push(rows[++i]);
      const names = group.map((r) => `${labelOf(profile.cards, r.cardId!)} ${rupees(-BigInt(r.delta))}`).join(" and ");
      const start = group.length === 2 ? "Start both payments" : group.length > 2 ? "Start the payments" : `Pay ${labelOf(profile.cards, row.cardId!)}`;
      out.push({
        key: row.id,
        icon: <Wallet size={21} />,
        tone: round ? "blue" : "",
        title: `${day(row.date)} · ${round === 1 && group.length > 1 ? "Second payment" : start}`,
        note: group.some((r) => r.conditional) ? `${names}. Only after the deposit clears.` : names,
        amount: group.reduce((a, r) => a + BigInt(r.delta), 0n),
      });
      round++;
      continue;
    }
    const delta = BigInt(row.delta);
    const kind = profile.events.find((e) => e.id === row.id)?.kind ?? (delta < 0n ? "emergency" : "other_income");
    const title = { salary: "Salary arrives", other_income: "Money arrives", essential: "Pay rent and bills", emi: "Loan EMI", other_expense: "Other expense", emergency: "Extra expense" }[kind];
    const note = delta > 0n ? "Wait for the deposit to clear." : row.negative ? "This would overdraw your account." : row.belowReserve ? `Only ${rupees(row.balance)} remains, below your reserve.` : `${rupees(row.balance)} remains`;
    out.push({
      key: row.id,
      icon: kind === "emi" ? <Landmark size={21} /> : delta > 0n ? <Banknote size={21} /> : <Home size={21} />,
      tone: kind === "emi" ? "orange" : delta > 0n ? "" : "blue",
      title: `${day(row.date)} · ${title}`,
      note,
      amount: delta,
    });
  }
  return out;
}

function View({ profile, result }: { profile: WireProfile; result: Result }) {
  const { dataSet } = useStore();
  const save = useSavePlan();
  const path = result.cycle;
  const first = result.candidate;
  const later = path.payments.filter((p) => p.kind !== "draft");
  const laterTotal = later.reduce((a, p) => a + BigInt(p.amount), 0n);
  const entries = calendar(profile, path);
  const missed = uncovered(path);
  const reserve = BigInt(profile.reserve);
  const lowest = BigInt(path.cash.lowest);
  const now = result.health.usage;
  const monthName = new Date(`${profile.asOf}T00:00:00Z`).toLocaleString("en-IN", { month: "long", timeZone: "UTC" });
  const saveButton = (extra: string) => (
    <button type="button" className={`btn ${extra}`} onClick={save.show} disabled={!path.payments.length}>Save plan <Bookmark size={16} aria-hidden="true" /></button>
  );

  return (
    <>
      <PageHead title="Your improvement plan" sub={`${fullDay(profile.asOf)} · Based on your current cash flow`} action={saveButton("")} />
      <div className="grid stretch">
        <div className="box dark">
          <Waves />
          <div className="between">
            <div className="label">First payment</div>
            <span className="pill"><CalendarClock size={14} aria-hidden="true" />{day(profile.draft.initiateOn)}</span>
          </div>
          <div className="big mt">{rupees(profile.draft.total)}</div>
          <p className="mt">
            {profile.draft.total === "0"
              ? "No early payment fits your cash and reserve. The minimums are scheduled for their due dates."
              : first.minimums.every((m) => m.status === "covered_by_draft" || m.status === "none_due")
                ? "Cover both minimums, then reduce each card’s balance."
                : "Part of a minimum is paid separately, later in this plan."}
          </p>
          <SplitColumns cards={profile.cards} byCard={profile.draft.byCard} />
          <div className="line between">
            <Link href="/simulator/split" className="link">Edit split <SlidersHorizontal size={16} aria-hidden="true" /></Link>
            <Link href="/simulator" className="btn lime mini">Compare options <Arrow /></Link>
          </div>
        </div>
        <div className="box">
          <div className="between">
            <h2>Credit utilisation</h2>
            <Link href="/health/utilisation" className="link">Details <ArrowUpRight size={16} aria-hidden="true" /></Link>
          </div>
          <UsageGauge now={usageShare(now)} first={usageShare(first.snapshot.usage)} final={usageShare(path.final.usage)} label={usageText(path.final.usage)} />
          <div className="row legend">
            <div><small>Now</small><b>{usageText(now)}</b></div>
            <div><small>After today</small><b>{usageText(first.snapshot.usage)}</b></div>
            <div><small>After plan</small><b className="green">{usageText(path.final.usage)}</b></div>
          </div>
          <p className="mt">
            {laterTotal > 0n
              ? `The ${usageText(path.final.usage)} projection includes another ${rupees(laterTotal)} ${later.some((p) => p.initiateOn >= result.capacity.settleOn) ? "after salary" : "by the due dates"}.`
              : "No further payment is scheduled after the first one."}
          </p>
        </div>
      </div>
      <div className="grid top">
        <div className="box">
          <h2>Your payment calendar</h2>
          <div className="mt">
            <Notice tone={lowest < reserve || missed.length ? "warn" : "good"}>
              The lowest projected balance is {rupees(lowest)} on {day(path.cash.lowestOn)}.
              {lowest < reserve ? ` That is below your ${rupees(reserve)} reserve.` : ""}
            </Notice>
          </div>
          <div className="journey">
            {entries.map((e) => (
              <div className="between item" key={e.key}>
                <div className="row">
                  <div className={`ico ${e.tone}`} aria-hidden="true">{e.icon}</div>
                  <div>
                    <b>{e.title}</b>
                    <small>{e.note}</small>
                  </div>
                </div>
                <b className={`amount-wrap ${e.amount > 0n ? "green" : ""}`}>{e.amount > 0n ? "+" : "−"}{rupees(e.amount > 0n ? e.amount : -e.amount)}</b>
              </div>
            ))}
          </div>
          {entries.length === 0 && <p className="top">No payments or dated events are planned yet.</p>}
        </div>
        <div className="stack">
          {(missed.length > 0 || result.warnings.length > 0) && (
            <div className="stack gap">
              {missed.map((m) => (
                <Notice key={m.cardId} tone="warn" role="alert">
                  {labelOf(profile.cards, m.cardId)}’s minimum{m.dueOn ? ` due ${day(m.dueOn)}` : ""} is not funded in time.
                </Notice>
              ))}
              {result.warnings.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}
            </div>
          )}
          <div className="box">
            <h2>Check your plan</h2>
            <RowLink href="/stress" tone="orange" icon={<Activity size={21} />} title="Test a disruption" note="Try a salary delay or an extra bill." />
            <RowLink href="/simulator/timing" tone="blue" icon={<CalendarClock size={21} />} title="Check timing" note="See when balances might update." />
            <RowLink href="/progress/statements" icon={<FileCheck size={21} />} title="Check your statements" note="Compare balances after posting." />
          </div>
          <Notice tone="tip">Paying the minimum can still leave interest due. This estimate excludes fees and interest.</Notice>
          {saveButton("hideD")}
        </div>
      </div>
      <ScoreHelp profile={profile} result={result} />
      <SavePlanDialog
        open={save.open}
        onClose={save.close}
        profile={profile}
        schedule="cycle"
        defaultLabel={`${monthName} ${dataSet === "demo" ? "split " : ""}plan`}
        total={path.totalPaid}
        count={path.payments.length}
        conditional={path.rows.some((r) => r.conditional)}
      />
    </>
  );
}
