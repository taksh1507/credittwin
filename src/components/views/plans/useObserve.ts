"use client";

// Appends evidence to a saved plan. A retry of the same record reuses its key, so nothing is counted twice.
import { useEffect, useRef, useState } from "react";
import { api, newKey, RequestError, type PlanDetail } from "@/client/api";
import { useStore } from "@/client/store";

export function usePlan(id: string | null) {
  const { expire } = useStore();
  const [plan, setPlan] = useState<PlanDetail | null>(null);
  const [failure, setFailure] = useState<{ id: string; error: RequestError } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!id) return;
    let live = true;
    api.plan(id).then(
      (p) => {
        if (!live) return;
        setPlan(p);
        setFailure(null);
      },
      (error: RequestError) => {
        if (!live) return;
        if (error.status === 401) expire();
        setFailure({ id, error });
      },
    );
    return () => {
      live = false;
    };
  }, [id, attempt, expire]);
  return {
    plan: plan && plan.id === id ? plan : null,
    setPlan,
    error: failure && failure.id === id ? failure.error : null,
    retry: () => setAttempt((n) => n + 1),
  };
}

export function useObserve(planId: string | null, setPlan: (p: PlanDetail) => void) {
  const { expire, refreshPlans } = useStore();
  const keys = useRef(new Map<string, string>());
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const send = async (records: Record<string, unknown>[]) => {
    if (!planId) return false;
    setBusy(true);
    setProblem(null);
    try {
      for (const observation of records) {
        const signature = JSON.stringify([planId, observation]);
        if (!keys.current.has(signature)) keys.current.set(signature, newKey());
        setPlan(await api.observe(planId, { idempotencyKey: keys.current.get(signature), observation }));
        // Once stored, the same words typed again are a new record, not a retry.
        keys.current.delete(signature);
      }
      await refreshPlans();
      return true;
    } catch (error) {
      const e = error as RequestError;
      if (e.status === 401) expire();
      else setProblem(Object.values(e.fields)[0] ?? e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { send, busy, problem, clear: () => setProblem(null) };
}
