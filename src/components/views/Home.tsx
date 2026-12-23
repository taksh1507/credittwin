"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUpRight, ClipboardList, Layers, Lock, PieChart, Play, ShieldCheck, Split } from "lucide-react";
import { Orbits, ScoreGauge, Track, Waves } from "@/components/ui/art";
import { useStore } from "@/client/store";

/** Everything in the artwork is a labelled sample. It is never the visitor's own data. */
const SAMPLE = { score: 718, date: "22 Dec 2026", now: "70%", after: "55%", afterShare: 55, payment: "₹15,000" };

export function Home() {
  const store = useStore();
  const router = useRouter();

  const demo = async (to: string) => {
    await store.loadDemo();
    router.push(to);
  };
  const start = () => {
    const ready = store.dataSet === "personal" && store.ws?.ready;
    store.startPersonal();
    router.push(ready ? "/health" : "/score");
  };
  const tile = async (to: string) => {
    if (!store.profile) await demo(to);
    else router.push(to);
  };

  const tiles = [
    { to: "/health/utilisation", tone: "", Icon: PieChart, title: "Check your credit use", text: "See your card balances against their limits." },
    { to: "/simulator/split", tone: "blue", Icon: Split, title: "Try a different split", text: "See how moving ₹1 can cover a minimum payment." },
    { to: "/progress", tone: "orange", Icon: ClipboardList, title: "Check your progress", text: "Compare the plan with your next statement." },
  ];

  return (
    <>
      <div className="healthHero land">
        <div className="wrap hero">
          <div>
            <div className="label"><Layers size={18} aria-hidden="true" />Personal credit planner</div>
            <h1>
              Build a better <br />
              <span className="green">credit score.</span>
              <br /> Start with a plan.
            </h1>
            <p>See what’s using your credit limit, protect your due dates and check your progress with your next report.</p>
            <div className="row heroActions">
              <button type="button" className="btn" onClick={start} disabled={store.booting}>Check my credit health <ArrowRight size={18} aria-hidden="true" /></button>
              <button type="button" className="btn out" onClick={() => demo("/health")} disabled={store.booting}>Try demo <Play size={17} aria-hidden="true" /></button>
            </div>
            <div className="row sm gap"><Lock size={16} aria-hidden="true" />No bank login needed. Your score is optional.</div>
          </div>
          <div className="scoreart" role="img" aria-label={`Example only: a sample report entry of ${SAMPLE.score} dated ${SAMPLE.date}, and projected card utilisation falling from ${SAMPLE.now} to ${SAMPLE.after} after a ${SAMPLE.payment} payment posts`}>
            <Orbits />
            <div className="box scoreboard dark" aria-hidden="true">
              <Waves />
              <div className="between">
                <div className="label">CIBIL score</div>
                <span className="pill">Sample entry</span>
              </div>
              <ScoreGauge score={SAMPLE.score} caption={SAMPLE.date} />
            </div>
            <div className="shield" aria-hidden="true"><ShieldCheck size={38} /></div>
            <div className="floating" aria-hidden="true">
              <div className="sm">Projected card utilisation</div>
              <div className="row amount">{SAMPLE.now} <ArrowRight size={18} /> <span className="green">{SAMPLE.after}</span></div>
              <Track share={SAMPLE.afterShare} label="" />
              <small>After {SAMPLE.payment} posts</small>
            </div>
          </div>
        </div>
      </div>
      <div className="wrap third features">
        {tiles.map(({ to, tone, Icon, title, text }) => (
          <div key={to}>
            <div className={`ico ${tone}`} aria-hidden="true"><Icon size={24} /></div>
            <div>
              <h3>
                <Link href={to} onClick={(e) => { e.preventDefault(); void tile(to); }}>{title} <ArrowUpRight size={16} aria-hidden="true" /></Link>
              </h3>
              <p>{text}</p>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
