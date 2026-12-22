"use client";

import Link from "next/link";
import { useStore } from "./state";
import { rupees } from "./ui";

export function PlanList() {
  const { plans, status } = useStore();
  if (status === "starting") return <div className="loading" role="status"><span className="spinner" aria-hidden="true" /> Loading your plans…</div>;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>My progress</h1>
          <p className="muted">Saved forecasts stay as they were. Evidence is added beside them.</p>
        </div>
      </div>
      {plans.length === 0 ? (
        <section className="empty">
          <h2>No saved plans yet</h2>
          <p>Save a schedule, then come back to record what actually happened and check it against the forecast.</p>
          <Link href="/plan?tab=schedule" className="btn primary">Choose a schedule to save</Link>
        </section>
      ) : (
        <ul className="plan-list">
          {plans.map((p) => (
            <li key={p.id}>
              <Link href={`/progress/${p.id}`}>
                <span>
                  <strong>{p.label}</strong>
                  <small>
                    Revision {p.revision} · saved {new Date(p.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {p.observations} evidence record(s)
                  </small>
                </span>
                <span className="num">{rupees(p.totalPaise)} planned</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
