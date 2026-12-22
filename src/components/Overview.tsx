"use client";

import Link from "next/link";
import { useState } from "react";
import { formatDate } from "@/domain/date";
import { formatINR, formatPercent } from "@/domain/money";
import { Challenge } from "./Challenge";
import { ProfileEditor } from "./ProfileEditor";
import { useStore } from "./state";
import { cardLabel, Flag, Modal, rupees, Stat, toneFor, usageText } from "./ui";

export function Overview() {
  const { profile, result } = useStore();
  const [editing, setEditing] = useState(false);
  if (!profile || !result) return <Loading />;

  const { health, capacity } = result;
  const usage = health.usage;
  const [top, ...rest] = health.findings;
  const dueDates = [...new Set(profile.cards.map((c) => c.dueOn).filter(Boolean) as string[])].sort();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{profile.displayName}&apos;s credit health</h1>
          <p className="muted">As of {formatDate(profile.asOf, true)} · fictional figures in rupees</p>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={() => setEditing(true)}>Edit details</button>
          <Link href="/plan" className="btn primary">Compare payments →</Link>
        </div>
      </div>

      {top && (
        <div className={`finding-hero ${top.level}`}>
          <div>
            <p className="eyebrow">Strongest finding</p>
            <h2>{top.title}{top.amount !== null && top.id === "full-bill" ? `: ${formatINR(top.amount)} may stay unpaid` : ""}</h2>
            <p>{top.evidence}</p>
            <p className="muted">{top.action}</p>
          </div>
        </div>
      )}

      <div className="stats">
        <Stat label="Limit used" value={usageText(usage)} note={usage.status === "ok" ? `${rupees(usage.balance)} of ${rupees(usage.limit)}` : usage.messages[0]} />
        <Stat label="Billed" value={rupees(health.billed)} note="Open statements" />
        <Stat label="Minimums due" value={rupees(health.minimums)} note={dueDates.map((d) => formatDate(d)).join(" and ") || "No due date"} />
        <Stat label="Next due date" value={health.nextDue ? formatDate(health.nextDue) : "Unknown"} note={`Can pay ${formatINR(capacity.early)} today and keep the reserve`} />
      </div>

      <Challenge />

      <h2 className="section-title">Your cards</h2>
      <div className="card-grid">
        {profile.cards.map((c, i) => (
          <article key={c.id} className={`credit-card tone-border-${toneFor(i)}`}>
            <header>
              <h3><span className={`dot tone-${toneFor(i)}`} aria-hidden="true" /> {cardLabel(c)}</h3>
              <span className="num">{c.limit ? `${formatPercent(c.current, c.limit)} used` : "Limit unknown"}</span>
            </header>
            {c.limit && (
              <div className="meter" role="img" aria-label={`${cardLabel(c)} uses ${formatPercent(c.current, c.limit)} of its limit`}>
                <span className={`tone-${toneFor(i)}`} style={{ width: `${Math.min(100, (Number(c.current) / Number(c.limit)) * 100)}%` }} />
              </div>
            )}
            <h4>Entered as of today</h4>
            <dl>
              <div><dt>Current balance</dt><dd className="num">{rupees(c.current)}</dd></div>
              <div><dt>Limit</dt><dd className="num">{rupees(c.limit)}</dd></div>
              <div><dt>Bill remaining</dt><dd className="num">{rupees(c.statementDue)}</dd></div>
              <div><dt>Minimum due</dt><dd className="num">{rupees(c.minimumDue)}</dd></div>
              <div><dt>Due date</dt><dd>{c.dueOn ? formatDate(c.dueOn, true) : "Unknown"}</dd></div>
              {c.overdue !== "0" && c.overdue !== undefined && <div><dt>Overdue</dt><dd><Flag tone="bad">{rupees(c.overdue)}</Flag></dd></div>}
            </dl>
            <p className="reported">
              <strong>Last reported:</strong>{" "}
              {c.reportedBalance !== null && c.lastReportedOn ? `${rupees(c.reportedBalance)} on ${formatDate(c.lastReportedOn)}` : "No report entered"}
            </p>
          </article>
        ))}
      </div>

      {usage.messages.length > 0 && <ul className="note-list">{usage.messages.map((m) => <li key={m}>{m}</li>)}</ul>}

      {rest.length > 0 && (
        <>
          <h2 className="section-title">Also worth knowing</h2>
          <ul className="findings">
            {rest.map((f) => (
              <li key={f.id} className={f.level}>
                <div>
                  <strong>{f.title}</strong>
                  <p>{f.evidence}</p>
                </div>
                <p className="muted">{f.action}{f.date ? ` (${formatDate(f.date)})` : ""}</p>
              </li>
            ))}
          </ul>
        </>
      )}

      {profile.score && (
        <p className="muted">
          Score you entered: <strong>{profile.score.value}</strong> ({profile.score.bureau}, {formatDate(profile.score.observedOn, true)}). It is not used in any calculation.
        </p>
      )}

      <Modal open={editing} title="Edit fictional details" wide onClose={() => setEditing(false)}>
        <ProfileEditor onDone={() => setEditing(false)} />
      </Modal>
    </>
  );
}

export function Loading() {
  const { status } = useStore();
  if (status === "error" || status === "expired" || status === "invalid") return <p className="muted">Results are not available yet.</p>;
  return (
    <div className="loading" role="status">
      <span className="spinner" aria-hidden="true" /> Calculating your position…
    </div>
  );
}
