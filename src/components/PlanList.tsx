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
          <h1>My saved plans</h1>
          <p className="muted">Open a plan and tick off your payments.</p>
        </div>
      </div>
      {plans.length === 0 ? (
        <section className="empty">
          <h2>No saved plans yet</h2>
          <p>Get your advice, then save it here.</p>
          <Link href="/plan" className="btn primary">See my advice</Link>
        </section>
      ) : (
        <ul className="plan-list">
          {plans.map((p) => (
            <li key={p.id}>
              <Link href={`/progress/${p.id}`}>
                <span>
                  <strong>{p.label}</strong>
                  <small>
                    Saved {new Date(p.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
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
