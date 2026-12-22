"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useStore } from "./state";

const HOW = [
  ["1", "Tell us your money", "Bank balance, salary, bills and cards."],
  ["2", "See what to pay", "Which card, how much and on which day."],
  ["3", "Try \"what if\"", "Late salary? Surprise expense? Check before it happens."],
];

export function Home() {
  const { restart, status } = useStore();
  const router = useRouter();
  const example = async () => {
    await restart("reset_draft");
    router.push("/plan");
  };
  return (
    <div className="home">
      <section className="hero">
        <h1>Know what to pay on your credit cards</h1>
        <p className="lead">Answer a few questions. We show a safe payment that protects your due dates and your bank balance.</p>
        <div className="actions">
          <Link href="/start" className="btn primary big-btn">Enter my details →</Link>
          <button type="button" className="btn big-btn" onClick={example} disabled={status === "starting"}>Show me an example</button>
        </div>
        <p className="muted">Practice tool. Use made-up figures. No bank is connected and no money moves.</p>
      </section>
      <ol className="how">
        {HOW.map(([n, title, text]) => (
          <li key={n}><span>{n}</span><h2>{title}</h2><p>{text}</p></li>
        ))}
      </ol>
    </div>
  );
}
