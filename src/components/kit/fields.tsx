"use client";

// Real form controls in the design's field style. Every slider has an exact input beside it.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Calendar } from "lucide-react";
import { formatINR, parseRupees } from "@/domain/money";
import { fullDay } from "./format";

function Wrap(props: { id: string; label: string; hideLabel?: boolean; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  const note = props.error ?? props.hint;
  return (
    <div className="ctl">
      <label htmlFor={props.id} className={props.hideLabel ? "sr-only" : "f"}>{props.label}</label>
      <div className={props.error ? "field bad" : "field"}>{props.children}</div>
      {note && <small id={`${props.id}-note`} className={props.error ? "red" : ""}>{note}</small>}
    </div>
  );
}

const grouped = (paise: string | null) => (paise === null ? "" : formatINR(paise).replace("₹", ""));

/** Keeps what the user typed and only commits exact, valid amounts. */
export function MoneyField(props: {
  label: string;
  value: string | null;
  onChange: (paise: string | null) => void;
  optional?: boolean;
  hint?: ReactNode;
  error?: string | null;
  hideLabel?: boolean;
  icon?: ReactNode;
}) {
  const id = useId();
  const [text, setText] = useState(grouped(props.value));
  const [invalid, setInvalid] = useState(false);
  const focused = useRef(false);

  useEffect(() => {
    if (focused.current) return;
    setText(grouped(props.value));
    setInvalid(false);
  }, [props.value]);

  const commit = (next: string) => {
    setText(next);
    if (next.trim() === "") {
      setInvalid(!props.optional);
      if (props.optional) props.onChange(null);
      return;
    }
    const paise = parseRupees(next);
    setInvalid(paise === null);
    if (paise !== null) props.onChange(paise.toString());
  };

  const error = invalid ? "Enter rupees with at most two decimals" : props.error;
  return (
    <Wrap id={id} label={props.label} hideLabel={props.hideLabel} hint={props.hint} error={error}>
      <span aria-hidden="true">₹</span>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        value={text}
        placeholder="Enter amount"
        aria-invalid={!!error}
        aria-describedby={error || props.hint ? `${id}-note` : undefined}
        onFocus={() => (focused.current = true)}
        onBlur={() => {
          focused.current = false;
          setText(grouped(props.value));
          setInvalid(false);
        }}
        onChange={(e) => commit(e.target.value)}
      />
      {props.icon}
    </Wrap>
  );
}

export function TextField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  inputMode?: "text" | "numeric" | "decimal";
  hint?: ReactNode;
  error?: string | null;
  icon?: ReactNode;
  suffix?: string;
}) {
  const id = useId();
  return (
    <Wrap id={id} label={props.label} hint={props.hint} error={props.error}>
      <input
        id={id}
        type="text"
        autoComplete="off"
        inputMode={props.inputMode}
        value={props.value}
        placeholder={props.placeholder}
        aria-invalid={!!props.error}
        aria-describedby={props.error || props.hint ? `${id}-note` : undefined}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {props.suffix && <span aria-hidden="true">{props.suffix}</span>}
      {props.icon}
    </Wrap>
  );
}

/** Shows the date written out; the native date input takes over while it has focus. */
export function DateField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  min?: string;
  max?: string;
  hint?: ReactNode;
  error?: string | null;
}) {
  const id = useId();
  return (
    <Wrap id={id} label={props.label} hint={props.hint} error={props.error}>
      <span className="datebox">
        <span className="datetext" aria-hidden="true">{props.value ? fullDay(props.value) : "Select date"}</span>
        <input
          id={id}
          type="date"
          value={props.value}
          min={props.min}
          max={props.max}
          aria-invalid={!!props.error}
          aria-describedby={props.error || props.hint ? `${id}-note` : undefined}
          onChange={(e) => props.onChange(e.target.value)}
          onClick={(e) => {
            try {
              e.currentTarget.showPicker();
            } catch {
              // Not every browser allows opening the picker from script.
            }
          }}
        />
      </span>
      <Calendar size={18} aria-hidden="true" />
    </Wrap>
  );
}

export function SelectField(props: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  const id = useId();
  return (
    <Wrap id={id} label={props.label}>
      <select id={id} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </Wrap>
  );
}

export function Slider(props: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; valueText: string; tone?: "split" }) {
  const share = props.max > props.min ? ((props.value - props.min) / (props.max - props.min)) * 100 : 0;
  return (
    <input
      type="range"
      className={props.tone === "split" ? "slider split-range" : "slider"}
      style={{ "--fill": `${share}%` } as React.CSSProperties}
      aria-label={props.label}
      aria-valuetext={props.valueText}
      min={props.min}
      max={props.max}
      step={props.step ?? 1}
      value={props.value}
      onChange={(e) => props.onChange(Number(e.target.value))}
    />
  );
}

export function Modal(props: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (props.open && !dialog.open) dialog.showModal();
    if (!props.open && dialog.open) dialog.close();
  }, [props.open]);
  return (
    <dialog ref={ref} className="modal box" aria-labelledby={titleId} onClose={props.onClose}>
      {props.open && (
        <>
          <div className="between">
            <h2 id={titleId}>{props.title}</h2>
            <button type="button" className="btn out mini" onClick={props.onClose}>Close</button>
          </div>
          <div className="stack top">{props.children}</div>
        </>
      )}
    </dialog>
  );
}
