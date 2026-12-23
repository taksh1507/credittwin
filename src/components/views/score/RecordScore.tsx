"use client";

import Link from "next/link";
import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { byReportDate, scoreSummary, type ScoreEntry } from "@/domain/scores";
import { api, RequestError } from "@/client/api";
import { Modal } from "@/components/ui/fields";
import { fullDay } from "@/components/ui/format";
import { Arrow, ErrorBox, Notice, PageHead, Skeleton } from "@/components/ui/ui";
import { useStore } from "@/client/store";
import { ScoreForm } from "./ScoreForm";

export function RecordScore() {
  const store = useStore();
  const [editing, setEditing] = useState<ScoreEntry | null>(null);
  const [removing, setRemoving] = useState<ScoreEntry | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  if (store.booting) return <div className="top"><Skeleton /></div>;
  const dataSet = store.dataSet ?? "personal";
  const entries = byReportDate(store.scores).reverse();
  const { change } = scoreSummary(store.scores);

  const remove = async () => {
    if (!removing) return;
    setFailure(null);
    try {
      store.setScores((await api.deleteScore(removing.id)).scores);
      setMessage(`Deleted the ${fullDay(removing.reportDate)} entry.`);
      if (editing?.id === removing.id) setEditing(null);
    } catch (e) {
      if ((e as RequestError).status === 401) store.expire();
      else setFailure((e as Error).message);
    }
    setRemoving(null);
  };

  return (
    <>
      <PageHead title="Record a score" sub="Use the date and score printed on your report." />
      <div className="grid">
        <div className="box">
          <h2>{editing ? `Edit the ${fullDay(editing.reportDate)} entry` : "Report details"}</h2>
          <ScoreForm
            key={editing?.id ?? "new"}
            dataSet={dataSet}
            editing={editing}
            submitLabel={editing ? "Save changes" : "Save entry"}
            secondary={editing ? <button type="button" className="link" onClick={() => setEditing(null)}>Cancel</button> : <Link href="/progress" className="link">Cancel</Link>}
            onSaved={() => {
              setMessage(editing ? "Entry updated." : "Entry saved.");
              setEditing(null);
              if (!store.dataSet) store.startPersonal();
            }}
          />
          {message && <div className="top"><Notice role="status">{message} <Link href="/progress" className="link">See progress</Link></Notice></div>}
        </div>
        <div className="box">
          <div className="between">
            <h2>Previous entries</h2>
            <span className="tag">CIBIL</span>
          </div>
          {failure && <div className="top"><ErrorBox message={failure} /></div>}
          <div className="top">
            {entries.length === 0 && <p>No entries yet.</p>}
            {entries.map((e) => (
              <div className="between item" key={e.id}>
                <span className="sm">{fullDay(e.reportDate)}</span>
                <span className="row gap">
                  <b>{e.score}</b>
                  <button type="button" className="mark plain" aria-label={`Edit the ${fullDay(e.reportDate)} entry`} onClick={() => { setEditing(e); setMessage(null); }}><Pencil size={15} aria-hidden="true" /></button>
                  <button type="button" className="mark plain" aria-label={`Delete the ${fullDay(e.reportDate)} entry`} onClick={() => setRemoving(e)}><Trash2 size={15} aria-hidden="true" /></button>
                </span>
              </div>
            ))}
          </div>
          {change && <p className="note">{change}.</p>}
          <div className="top"><Notice tone="tip">Compare scores from the same bureau. If a report shows no score, leave the field empty.</Notice></div>
          <div className="top"><Link href="/health" className="link">Continue without a score <Arrow /></Link></div>
        </div>
      </div>
      <Modal open={removing !== null} title="Delete this entry?" onClose={() => setRemoving(null)}>
        <p>{removing && `${removing.score} dated ${fullDay(removing.reportDate)} will be permanently deleted.`}</p>
        <button type="button" className="btn danger" onClick={remove}>Delete entry</button>
      </Modal>
    </>
  );
}
