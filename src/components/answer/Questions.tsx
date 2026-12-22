"use client";

import { useState, type ReactNode } from "react";
import { useStore } from "../state";
import { Goal, OwnSplit, PayNowOrLater } from "./Choices";
import { LateSalary, Surprise } from "./WhatIf";

const QUESTIONS: [id: string, icon: string, title: string, body: () => ReactNode][] = [
  ["late", "⏰", "What if my salary comes late?", () => <LateSalary />],
  ["surprise", "🚑", "What if I get a surprise expense?", () => <Surprise />],
  ["wait", "⚖️", "Should I pay now or wait for salary?", () => <PayNowOrLater />],
  ["goal", "🎯", "How do I use less of my card limit?", () => <Goal />],
  ["own", "🔀", "What if I split the money differently?", () => <OwnSplit />],
];

export function Questions() {
  const { current } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section>
      <h2>🤔 Ask a question</h2>
      {QUESTIONS.map(([id, icon, title, body]) => (
        <div key={id} className={`question ${open === id ? "open" : ""}`}>
          <h3>
            <button type="button" aria-expanded={open === id} aria-controls={`q-${id}`} onClick={() => setOpen(open === id ? null : id)}>
              <span aria-hidden="true">{icon}</span> {title} <span className="chevron" aria-hidden="true">{open === id ? "−" : "+"}</span>
            </button>
          </h3>
          {open === id && <div id={`q-${id}`} role="region" aria-label={title} className={`question-body ${current ? "" : "stale"}`}>{body()}</div>}
        </div>
      ))}
    </section>
  );
}
