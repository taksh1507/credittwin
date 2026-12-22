"use client";

// One store for the working inputs and the latest server result, shared by the three screens.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { WireProfile } from "@/domain/schema";
import { api, RequestError, type PlanSummary, type Result } from "./api";

const STORAGE_KEY = "credittwin.draft.v1";

export type Status = "starting" | "ready" | "updating" | "invalid" | "error" | "expired";

interface Store {
  profile: WireProfile | null;
  result: Result | null;
  /** True when `result` was calculated from exactly the inputs on screen. */
  current: boolean;
  status: Status;
  error: string | null;
  fields: Record<string, string>;
  plans: PlanSummary[];
  parentPlan: { id: string; label: string } | null;
  setProfile: (change: (p: WireProfile) => WireProfile) => void;
  setParentPlan: (plan: { id: string; label: string } | null) => void;
  setPlans: (change: (p: PlanSummary[]) => PlanSummary[]) => void;
  restart: (action: "resume" | "reset_draft" | "blank_draft" | "clear_session") => Promise<void>;
  retry: () => void;
  expire: () => void;
}

const Context = createContext<Store | null>(null);

export function useStore(): Store {
  const store = useContext(Context);
  if (!store) throw new Error("useStore must be used inside StoreProvider");
  return store;
}

function saved(): WireProfile | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as WireProfile) : null;
  } catch {
    return null;
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [profile, setProfileState] = useState<WireProfile | null>(null);
  const [calculated, setCalculated] = useState<{ profile: WireProfile; result: Result } | null>(null);
  // The outcome of the latest request, tagged with the inputs it belongs to. "Updating" is derived from that.
  const [outcome, setOutcome] = useState<{ profile: WireProfile; attempt: number; status: Status; error: string | null; fields: Record<string, string> } | null>(null);
  const [boot, setBoot] = useState<{ starting: boolean; error: string | null }>({ starting: true, error: null });
  const [expired, setExpired] = useState(false);
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [parentPlan, setParentPlan] = useState<{ id: string; label: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const sequence = useRef(0);
  const booted = useRef(false);

  const restart = useCallback<Store["restart"]>(async (action) => {
    setBoot({ starting: true, error: null });
    setExpired(false);
    try {
      const data = await api.demo(action);
      const keep = action === "resume" && !data.expired ? saved() : null;
      setProfileState(keep ?? data.profile);
      setCalculated(null);
      setParentPlan(null);
      setPlans(data.plans);
      setAttempt((n) => n + 1);
      setBoot({ starting: false, error: null });
    } catch (e) {
      setBoot({ starting: false, error: e instanceof Error ? e.message : "Could not start the demo." });
    }
  }, []);

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    queueMicrotask(() => void restart("resume"));
  }, [restart]);

  useEffect(() => {
    if (!profile) return;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // Private browsing can block storage. The app still works without it.
    }
    const id = ++sequence.current;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await api.simulate(profile, controller.signal);
        if (id !== sequence.current) return; // a newer input is already on its way
        setCalculated({ profile, result });
        setOutcome({ profile, attempt, status: "ready", error: null, fields: {} });
      } catch (e) {
        if (id !== sequence.current || (e as Error).name === "AbortError") return;
        const failure = e as RequestError;
        if (failure.status === 401) setExpired(true);
        setOutcome({ profile, attempt, status: failure.status === 422 ? "invalid" : "error", error: failure.message, fields: failure.fields ?? {} });
      }
    }, 140);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [profile, attempt]);

  const setProfile = useCallback<Store["setProfile"]>((change) => {
    setProfileState((p) => (p ? change(p) : p));
  }, []);

  const expire = useCallback(() => setExpired(true), []);

  const latest = outcome && outcome.profile === profile && outcome.attempt === attempt ? outcome : null;
  const status: Status = expired ? "expired" : boot.starting ? "starting" : boot.error ? "error" : (latest?.status ?? "updating");
  const error = boot.error ?? latest?.error ?? null;
  const fields = useMemo(() => latest?.fields ?? {}, [latest]);

  const value = useMemo<Store>(
    () => ({
      profile,
      result: calculated?.result ?? null,
      current: !!calculated && calculated.profile === profile && status === "ready",
      status,
      error,
      fields,
      plans,
      parentPlan,
      setProfile,
      setParentPlan,
      setPlans,
      restart,
      retry: () => (profile && !boot.error ? setAttempt((n) => n + 1) : void restart("resume")),
      expire,
    }),
    [profile, calculated, status, error, fields, plans, parentPlan, setProfile, restart, expire, boot.error],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}
