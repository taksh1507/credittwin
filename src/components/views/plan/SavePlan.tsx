"use client";

// Saves exactly the schedule on screen. The server recalculates it from the same inputs.
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { formatDate } from "@/domain/date";
import type { WireProfile } from "@/domain/schema";
import { api, newKey, RequestError } from "@/client/api";
import { Modal, TextField } from "@/components/ui/fields";
import { plural, rupees } from "@/components/ui/format";
import { ErrorBox, Notice } from "@/components/ui/ui";
import { useStore } from "@/client/store";

export type ScheduleKind = "cycle" | "required" | "wait" | "target";

export function useSavePlan() {
  const [open, setOpen] = useState(false);
  return { open, show: () => setOpen(true), close: () => setOpen(false) };
}

export function SavePlanDialog(props: {
  open: boolean;
  onClose: () => void;
  profile: WireProfile;
  schedule: ScheduleKind;
  defaultLabel: string;
  total: string;
  count: number;
  conditional: boolean;
}) {
  const store = useStore();
  const router = useRouter();
  const [label, setLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const keys = useRef(new Map<string, string>());
  const name = label ?? props.defaultLabel;
  const delay = props.profile.stress.delayDays;
  const expense = props.profile.stress.emergency;
  const parent = store.ws?.parentPlan ?? null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setFailure("Name the plan.");
    setBusy(true);
    setFailure(null);
    const body = { profile: props.profile, schedule: props.schedule, label: name.trim(), parentPlanId: parent?.id ?? null, dataSet: store.dataSet };
    const signature = JSON.stringify(body);
    if (!keys.current.has(signature)) keys.current.set(signature, newKey());
    try {
      const { id } = await api.savePlan({ ...body, idempotencyKey: keys.current.get(signature) });
      store.patch({ savedSignature: signature, parentPlan: null });
      await store.refreshPlans();
      props.onClose();
      router.push(`/plans/${id}`);
    } catch (error) {
      const failed = error as RequestError;
      if (failed.status === 401) store.expire();
      else setFailure(Object.values(failed.fields)[0] ?? failed.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={props.open} title="Save this plan" onClose={props.onClose}>
      <form className="stack" onSubmit={save} noValidate>
        <TextField label="Plan name" value={name} onChange={setLabel} />
        <p>
          {rupees(props.total)} in {plural(props.count, "payment")}, starting {formatDate(props.profile.draft.initiateOn, true)}.{" "}
          {delay > 0 ? `Assumes your salary is ${plural(delay, "day")} late.` : "Assumes your salary arrives on time."}
          {expense.amount !== "0" ? ` Includes a ${rupees(expense.amount)} extra expense on ${formatDate(expense.on)}.` : ""}
          {parent ? ` Saved as a new version of “${parent.label}”.` : ""}
        </p>
        {props.conditional && <Notice tone="warn">Payments due on salary day stay conditional: start them only after the deposit clears.</Notice>}
        {failure && <ErrorBox message={failure} />}
        <button type="submit" className="btn" disabled={busy}>{busy ? "Saving…" : "Save plan"}</button>
      </form>
    </Modal>
  );
}
