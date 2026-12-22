"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useStore } from "./state";
import { Modal } from "./ui";

const NAV = [
  { href: "/", label: "My credit health" },
  { href: "/plan", label: "My action plan" },
  { href: "/progress", label: "My progress" },
];

function StatusBanner() {
  const { status, error, fields, retry, restart, result } = useStore();
  if (status === "expired")
    return (
      <div className="banner bad" role="alert">
        <span>Your demo session has expired. Saved plans from it are no longer available.</span>
        <button className="btn small" onClick={() => restart("reset_draft")}>Start a new session</button>
      </div>
    );
  if (status === "error")
    return (
      <div className="banner bad" role="alert">
        <span>{error} {result ? "The figures below are from before this error." : ""}</span>
        <button className="btn small" onClick={retry}>Retry</button>
      </div>
    );
  if (status === "invalid")
    return (
      <div className="banner warn" role="alert">
        <span>
          {Object.values(fields)[0] ?? error} Your entries are kept. Results below are from the last valid inputs.
        </span>
      </div>
    );
  return null;
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { result, status, restart, plans } = useStore();
  const [assumptions, setAssumptions] = useState(false);
  const [reset, setReset] = useState(false);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  const choose = async (action: "reset_draft" | "clear_session") => {
    setReset(false);
    await restart(action);
  };

  return (
    <>
      <a href="#main" className="skip">Skip to content</a>
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/" className="brand">
            <span className="brand-mark" aria-hidden="true"><i /><i /></span>
            CreditTwin
          </Link>
          <span className="demo-pill">Fictional demo</span>
          <div className="topbar-actions">
            <button type="button" className="btn ghost small" onClick={() => setAssumptions(true)}>Assumptions</button>
            <button type="button" className="btn ghost small" onClick={() => setReset(true)}>Reset</button>
          </div>
          <nav aria-label="Primary">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} aria-current={active(item.href) ? "page" : undefined}>
                {item.label}
                {item.href === "/progress" && plans.length > 0 && <span className="count">{plans.length}</span>}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main id="main" className="page">
        <StatusBanner />
        <p className="sr-only" aria-live="polite">{status === "updating" ? "Recalculating" : status === "ready" ? "Results updated" : ""}</p>
        {children}
      </main>

      <footer className="footer">
        Synthetic data only. No bank or bureau is connected, no money moves, and no credit score is predicted.
      </footer>

      <Modal open={assumptions} title="Assumptions behind every figure" onClose={() => setAssumptions(false)}>
        <ul className="plain-list">{result?.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
        <h3>How this connects to credit health</h3>
        <p>
          Paying on time and using less of your limits both matter to credit health. CreditTwin calculates balances,
          obligations and scenarios. It cannot reproduce a bureau&apos;s score formula, promise a points change, explain why a
          score moved, or predict approval, interest rates or when a lender sees an update.
        </p>
        <h3>Reporting estimate</h3>
        <p>
          Reference dates are the 9th, 16th, 23rd and month-end. Changed accounts are assumed submitted four days later,
          full files by the 5th of the next month, with three days to ingest. Rules version {result?.reportingRuleVersion}.
        </p>
        <h3>Calculation trace</h3>
        <ul className="plain-list muted">{result?.trace.map((t) => <li key={t}>{t}</li>)}</ul>
      </Modal>

      <Modal open={reset} title="Reset the demo" onClose={() => setReset(false)}>
        <div className="choice">
          <div>
            <h3>Reset the experiment</h3>
            <p className="muted">Restores the sample inputs. Your {plans.length} saved plan(s) and their history stay.</p>
          </div>
          <button type="button" className="btn primary" onClick={() => choose("reset_draft")}>Reset inputs</button>
        </div>
        <div className="choice">
          <div>
            <h3>Clear the session</h3>
            <p className="muted">Permanently deletes this session&apos;s saved plans and evidence. This cannot be undone.</p>
          </div>
          <button type="button" className="btn danger" onClick={() => choose("clear_session")}>Delete and start over</button>
        </div>
      </Modal>
    </>
  );
}
