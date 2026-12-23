"use client";

// One dated score from a report. Used by the optional starting point and by the history screen.
import { useState, type ReactNode } from "react";
import { BUREAU, latestReportDate, scoreSchema, type DataSet, type ScoreEntry, SCORE_MAX, SCORE_MIN } from "@/domain/scores";
import { api, RequestError, type ScoreInput } from "@/client/api";
import { DateField, SelectField, TextField } from "@/components/ui/fields";
import { fullDay } from "@/components/ui/format";
import { Arrow, ErrorBox, Notice } from "@/components/ui/ui";
import { useStore } from "@/client/store";

export function ScoreForm(props: {
  dataSet: DataSet;
  editing?: ScoreEntry | null;
  submitLabel: string;
  secondary: ReactNode;
  onSaved: () => void;
  onTyped?: (score: number | null) => void;
}) {
  const { setScores, expire, scores } = useStore();
  const latest = latestReportDate(props.dataSet);
  const [date, setDate] = useState(props.editing?.reportDate ?? latest);
  const [value, setValue] = useState(props.editing ? String(props.editing.score) : "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState(false);
  const [busy, setBusy] = useState(false);

  const type = (text: string) => {
    setValue(text);
    setDuplicate(false);
    const n = Number(text);
    props.onTyped?.(/^\d{3}$/.test(text) && n >= SCORE_MIN && n <= SCORE_MAX ? n : null);
  };

  const save = async (replace: boolean) => {
    setFailure(null);
    const input: ScoreInput = { dataSet: props.dataSet, bureau: BUREAU, reportDate: date, score: value.trim() === "" ? NaN : Number(value), replace };
    const parsed = scoreSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const data = props.editing ? await api.updateScore(props.editing.id, input) : await api.createScore(input);
      setScores(data.scores);
      setValue("");
      setDuplicate(false);
      props.onSaved();
    } catch (error) {
      const e = error as RequestError;
      if (e.status === 401) expire();
      else if (e.code === "duplicate_date" && !props.editing) setDuplicate(true);
      else {
        setErrors(e.fields);
        setFailure(e.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const existing = scores.find((s) => s.dataSet === props.dataSet && s.reportDate === date);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save(false);
      }}
    >
      <div className="two phoneStack top">
        <SelectField label="Score source" value={BUREAU} onChange={() => {}} options={[[BUREAU, BUREAU]]} />
        <DateField label="Report date" value={date} max={latest} onChange={(v) => { setDate(v); setDuplicate(false); }} error={errors.reportDate} />
      </div>
      <div className="top">
        <TextField label="Score on the report" value={value} onChange={type} inputMode="numeric" placeholder={`${SCORE_MIN} – ${SCORE_MAX}`} error={errors.score} />
      </div>
      <p className="mt">Enter a score between {SCORE_MIN} and {SCORE_MAX}, only if your report shows one.</p>
      <div className="top">
        <Notice tone="tip">Use the score and date on your report. Leave out your PAN, card numbers and passwords.</Notice>
      </div>
      {failure && <div className="top"><ErrorBox message={failure} /></div>}
      {duplicate && (
        <div className="top stack gap" role="alert">
          <Notice tone="warn">
            You already have an entry dated {fullDay(date)}
            {existing ? ` (${existing.score})` : ""}. Replace it with {value}?
          </Notice>
          <div className="row">
            <button type="button" className="btn mini" disabled={busy} onClick={() => save(true)}>Replace entry</button>
            <button type="button" className="btn out mini" onClick={() => setDuplicate(false)}>Keep the old one</button>
          </div>
        </div>
      )}
      <div className="line between">
        {props.secondary}
        <button type="submit" className="btn" disabled={busy}>{busy ? "Saving…" : props.submitLabel} <Arrow /></button>
      </div>
    </form>
  );
}
