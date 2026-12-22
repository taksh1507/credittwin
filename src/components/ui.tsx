"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { formatINR, formatPercent, parseRupees, toRupeeInput } from "@/domain/money";

export const rupees = (v: string | null | undefined) => (v === null || v === undefined ? "Unknown" : formatINR(v));
export const usageText = (u: { status: string; balance: string | null; limit: string | null }) =>
  u.status === "ok" && u.balance !== null && u.limit !== null ? formatPercent(u.balance, u.limit) : "—";

export const cardLabel = (card: { id: string; name?: string }) => card.name ?? `Card ${card.id}`;
/** A rupee field that keeps what the user typed and only commits exact, valid amounts. */
export function MoneyField(props: {
  label: string;
  value: string | null;
  onChange: (paise: string | null) => void;
  optional?: boolean;
  hint?: string;
  error?: string;
  hideLabel?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState(toRupeeInput(props.value));
  const [invalid, setInvalid] = useState(false);
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) {
      setText(toRupeeInput(props.value));
      setInvalid(false);
    }
  }, [props.value]);

  const commit = (next: string) => {
    setText(next);
    if (next.trim() === "") {
      if (props.optional) {
        setInvalid(false);
        props.onChange(null);
      } else setInvalid(true);
      return;
    }
    const paise = parseRupees(next);
    setInvalid(paise === null);
    if (paise !== null) props.onChange(paise.toString());
  };

  const message = invalid ? "Enter rupees with at most two decimals" : props.error;
  return (
    <div className="field">
      <label htmlFor={id} className={props.hideLabel ? "sr-only" : undefined}>{props.label}</label>
      <div className="money-input">
        <span aria-hidden="true">₹</span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={text}
          placeholder={props.optional ? "Unknown" : "0"}
          aria-invalid={!!message}
          aria-describedby={message || props.hint ? `${id}-note` : undefined}
          onFocus={() => (focused.current = true)}
          onBlur={() => {
            focused.current = false;
            setText(toRupeeInput(props.value));
            setInvalid(false);
          }}
          onChange={(e) => commit(e.target.value)}
        />
      </div>
      {(message || props.hint) && (
        <small id={`${id}-note`} className={message ? "error-text" : "muted"}>{message ?? props.hint}</small>
      )}
    </div>
  );
}

export function TextField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: "text" | "date" | "number";
  min?: number;
  max?: number;
  error?: string;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      <input
        id={id}
        type={props.type ?? "text"}
        value={props.value}
        min={props.min}
        max={props.max}
        aria-invalid={!!props.error}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {(props.error || props.hint) && <small className={props.error ? "error-text" : "muted"}>{props.error ?? props.hint}</small>}
    </div>
  );
}

export function Modal(props: { open: boolean; title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (props.open && !dialog.open) dialog.showModal();
    if (!props.open && dialog.open) dialog.close();
  }, [props.open]);
  return (
    <dialog ref={ref} className={props.wide ? "modal wide" : "modal"} aria-labelledby={titleId} onClose={props.onClose}>
      <div className="modal-head">
        <h2 id={titleId}>{props.title}</h2>
        <button type="button" className="btn ghost" onClick={props.onClose}>Close</button>
      </div>
      {props.open && <div className="modal-body">{props.children}</div>}
    </dialog>
  );
}

export function Flag({ tone, children }: { tone: "good" | "warn" | "bad" | "plain"; children: ReactNode }) {
  const icon = { good: "✓", warn: "!", bad: "✕", plain: "•" }[tone];
  return (
    <span className={`flag ${tone}`}>
      <span aria-hidden="true">{icon}</span> {children}
    </span>
  );
}

export function Details({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="panel details" open={open}>
      <summary>{title}</summary>
      <div className="details-body">{children}</div>
    </details>
  );
}

export function Loading() {
  return (
    <div className="loading" role="status">
      <span className="spinner" aria-hidden="true" /> Working out your advice…
    </div>
  );
}

/** A large yes/no answer to one question the user actually has. */
export function Check({ tone, question, answer, note, children }: { tone: "good" | "warn" | "bad"; question: string; answer: string; note?: string; children?: ReactNode }) {
  return (
    <div className={`check-tile ${tone}`} role="group" aria-label={question}>
      <span className="check-icon" aria-hidden="true">{tone === "good" ? "✓" : tone === "warn" ? "!" : "✕"}</span>
      <p className="check-question">{question}</p>
      <p className="check-answer num">{answer}</p>
      {note && <p className="muted">{note}</p>}
      {children}
    </div>
  );
}
