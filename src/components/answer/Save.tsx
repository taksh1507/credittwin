"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api, newKey, RequestError } from "../api";
import { useStore } from "../state";

export function Save() {
  const { profile, result, current, parentPlan, setParentPlan, setPlans, expire } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<{ signature: string; key: string } | null>(null);
  const router = useRouter();
  if (!profile || !result) return null;

  const save = async () => {
    setBusy(true);
    setError(null);
    const label = `Plan from ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
    const body = { profile, schedule: "cycle", label, parentPlanId: parentPlan?.id ?? null };
    // A retry of the same save reuses its key, so the server stores it only once.
    const signature = JSON.stringify(body);
    if (pending.current?.signature !== signature) pending.current = { signature, key: newKey() };
    try {
      const { id, plan } = await api.savePlan({ ...body, idempotencyKey: pending.current.key });
      setPlans((plans) => [{ ...plan, observations: 0 }, ...plans.filter((p) => p.id !== id)]);
      setParentPlan(null);
      router.push(`/progress/${id}`);
    } catch (e) {
      const failure = e as RequestError;
      if (failure.status === 401) expire();
      setError(failure.message);
      setBusy(false);
    }
  };

  return (
    <section className="panel save-box">
      <div>
        <h2>✅ Happy with this?</h2>
        <p className="muted">Save it and tick off each payment as you make it. Saving does not send any money.</p>
      </div>
      <button type="button" className="btn primary big-btn" onClick={save} disabled={busy || !current || result.cycle.payments.length === 0}>
        {busy ? "Saving…" : "Save my plan"}
      </button>
      {error && <div className="banner bad" role="alert"><span>{error}</span></div>}
    </section>
  );
}
