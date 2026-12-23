"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Activity, ArrowUpRight, Bookmark, ChartNoAxesCombined, FlaskConical, HeartPulse, ListChecks, Play, ShieldCheck, SlidersHorizontal, SlidersVertical, UserRound } from "lucide-react";
import { Modal } from "@/components/ui/fields";
import { ErrorBox } from "@/components/ui/ui";
import { useStore } from "@/client/store";

const NAV = [
  { href: "/health", label: "Credit health", short: "Health", Icon: HeartPulse },
  { href: "/plan", label: "Improvement plan", short: "Plan", Icon: ListChecks },
  { href: "/simulator", label: "Simulator", short: "Simulate", Icon: SlidersVertical },
  { href: "/stress", label: "Stress tests", short: "Stress", Icon: Activity },
  { href: "/progress", label: "Progress", short: "Progress", Icon: ChartNoAxesCombined },
  { href: "/plans", label: "Saved plans", short: "Saved", Icon: Bookmark },
];

/** Screens that are a single guided task have no floating bar. */
const FOCUSED = ["/", "/score", "/start"];

type Confirm = "demo" | "personal" | "all";
const CONFIRM: Record<Confirm, { title: string; text: string; button: string }> = {
  demo: { title: "Reset sample data", text: "Restores the example figures and score entries, and deletes plans saved from the example. Your own details are not touched.", button: "Reset sample data" },
  personal: { title: "Delete my entries", text: "Permanently deletes your own details, score entries, saved plans and payment records. The example is not touched. This cannot be undone.", button: "Delete my entries" },
  all: { title: "Delete everything", text: "Permanently deletes this session: your entries, the example, saved plans, scores and records. This cannot be undone.", button: "Delete and start over" },
};

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const store = useStore();
  const { dataSet, ws, sim, expired, bootError } = store;
  const [menu, setMenu] = useState(false);
  const [about, setAbout] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const active = (href: string) => path === href || path.startsWith(`${href}/`);
  const home = path === "/";

  const tryDemo = async () => {
    await store.loadDemo();
    router.push("/health");
  };
  const close = (to?: string) => {
    setMenu(false);
    if (to) router.push(to);
  };
  const run = async () => {
    const what = confirm;
    setConfirm(null);
    setFailed(null);
    try {
      if (what === "demo") await store.resetDemo();
      if (what === "personal") await store.clearPersonal();
      if (what === "all") await store.clearAll();
      router.push(what === "demo" ? "/health" : "/");
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "That did not work. Try again.");
    }
  };

  return (
    <>
      <a href="#main" className="skip">Skip to content</a>
      <header>
        <div className="wrap nav">
          <Link href="/" className="brand" aria-label="CreditTwin home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="CreditTwin" width={640} height={146} />
          </Link>
          <nav className="links" aria-label="Primary">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} className={active(item.href) ? "active" : ""} aria-current={active(item.href) ? "page" : undefined}>
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="right">
            {home ? (
              <>
                <Link href="/score" className="btn mini hideM" onClick={store.startPersonal}>Start check <ArrowUpRight size={16} aria-hidden="true" /></Link>
                <button type="button" className="link plain hideD row gap" onClick={tryDemo} disabled={store.booting}>Try demo <Play size={16} aria-hidden="true" /></button>
              </>
            ) : (
              dataSet && (
                <span className="tag">
                  {dataSet === "demo" ? <FlaskConical size={14} aria-hidden="true" /> : <UserRound size={14} aria-hidden="true" />}
                  {dataSet === "demo" ? "Sample data" : "Your entries"}
                </span>
              )
            )}
            {(!home || dataSet) && (
              <button type="button" className="mark plain" aria-label="Help, reset and data options" onClick={() => setMenu(true)}>
                <SlidersHorizontal size={18} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="main">
        {expired && (
          <div className="wrap top">
            <ErrorBox message="Your session has expired. Saved plans and scores from it are no longer available." />
            <button type="button" className="btn mt" onClick={() => store.restart()}>Start a new session</button>
          </div>
        )}
        {bootError && <div className="wrap top"><ErrorBox message={bootError} retry={() => store.restart()} /></div>}
        {failed && <ErrorBox message={failed} />}
        <p className="sr-only" aria-live="polite">{store.profile ? (sim.current ? "Results updated" : "Recalculating") : ""}</p>
        {children}
      </main>

      <footer className={FOCUSED.includes(path) ? "wrap" : "wrap foot"}>
        <span className="row gap">
          <ShieldCheck size={16} aria-hidden="true" />
          Demo only. No bureau connection, money transfers or score predictions.
        </span>
      </footer>

      {!FOCUSED.includes(path) && (
        <nav className="bottom" aria-label="Sections">
          {NAV.map(({ href, short, Icon }) => (
            <Link key={href} href={href} className={active(href) ? "sel" : ""} aria-current={active(href) ? "page" : undefined}>
              <Icon size={20} aria-hidden="true" />
              {short}
            </Link>
          ))}
        </nav>
      )}

      <Modal open={menu} title="Help and data" onClose={() => setMenu(false)}>
        <button type="button" className="btn out" onClick={() => { setMenu(false); setAbout(true); }}>How it works and assumptions</button>
        {dataSet === "demo" && (
          <>
            <button type="button" className="btn out" onClick={() => { store.startPersonal(); close("/score"); }}>Use my own details</button>
            <button type="button" className="btn out" onClick={() => { setMenu(false); setConfirm("demo"); }}>Reset sample data</button>
          </>
        )}
        {dataSet === "personal" && (
          <>
            {ws?.ready && <button type="button" className="btn out" onClick={() => close("/start?step=1")}>Edit my details</button>}
            <button type="button" className="btn out" onClick={async () => { await store.loadDemo(); close("/health"); }}>Switch to the sample</button>
            <button type="button" className="btn out" onClick={() => { setMenu(false); setConfirm("personal"); }}>Delete my entries</button>
          </>
        )}
        {ws?.ready && ws.history.length > 0 && <button type="button" className="btn out" onClick={() => { store.resetPlan(); close(); }}>Reset to the original plan</button>}
        <button type="button" className="btn out" onClick={() => { setMenu(false); setConfirm("all"); }}>Delete everything</button>
      </Modal>

      <Modal open={confirm !== null} title={confirm ? CONFIRM[confirm].title : ""} onClose={() => setConfirm(null)}>
        <p>{confirm && CONFIRM[confirm].text}</p>
        <button type="button" className="btn danger" onClick={run}>{confirm && CONFIRM[confirm].button}</button>
      </Modal>

      <Modal open={about} title="Assumptions behind every figure" onClose={() => setAbout(false)}>
        {sim.result ? (
          <ul>{sim.result.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
        ) : (
          <p>Add your details or open the sample to see the assumptions used in the calculation.</p>
        )}
        <h3>How this connects to credit health</h3>
        <p>
          Paying on time and using less of your limits both matter to credit health. CreditTwin calculates balances,
          obligations and scenarios. It cannot reproduce a bureau&apos;s score formula, promise a points change, explain why a
          score moved, or predict approval, interest rates or when a lender sees an update.
        </p>
        <h3>Reporting estimate (illustrative)</h3>
        <p>
          Reference dates are the 9th, 16th, 23rd and month-end. Changed accounts are assumed submitted four days later,
          full files by the 5th of the next month, with three days to ingest. These dates are not verified against your lender.
        </p>
        {sim.result && (
          <>
            <h3>Calculation trace</h3>
            <ul>{sim.result.trace.map((t) => <li key={t}>{t}</li>)}</ul>
          </>
        )}
      </Modal>
    </>
  );
}
