"use client";

// The shared scenario. The demo and the user's own details are separate workspaces that never mix.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DEMO_AS_OF, demoProfile } from "@/domain/demo";
import { addDays } from "@/domain/date";
import { blankProfile } from "@/domain/sample";
import { testControls, withoutShocks } from "@/domain/scenario";
import type { WireProfile } from "@/domain/schema";
import { todayInIndia, type DataSet, type ScoreEntry } from "@/domain/scores";
import { api, type PlanSummary } from "./api";
import { emptyForm, type Form } from "@/components/start/form";
import { clearCalculations, useSim, type Sim } from "./useSim";

const STORAGE_KEY = "credittwin.workspaces.v2";

export interface Workspace {
  profile: WireProfile;
  /** The plan as first set up. Trials never change it. */
  original: WireProfile;
  history: WireProfile[];
  /** False until the four steps are finished. */
  ready: boolean;
  form: Form | null;
  testDelay: number;
  testExpense: { amount: string; on: string };
  stressBase: "plan" | "concentrate";
  splitTrial: Record<string, string> | null;
  savedSignature: string | null;
  parentPlan: { id: string; label: string } | null;
}

interface Saved {
  active: DataSet | null;
  demo?: Workspace;
  personal?: Workspace;
}

function workspace(profile: WireProfile, ready: boolean, extra: Partial<Workspace> = {}): Workspace {
  const controls = testControls(profile, { testDelay: 7, testExpense: { amount: "500000", on: addDays(profile.asOf, 3) } });
  return {
    profile,
    original: profile,
    history: [],
    ready,
    form: null,
    ...controls,
    stressBase: "plan",
    splitTrial: null,
    savedSignature: null,
    parentPlan: null,
    ...extra,
  };
}

/** Keeps the stress screens showing the shocks of the plan that is now active. */
const synced = (w: Workspace): Workspace => ({ ...w, ...testControls(w.profile, w) });

/** The demo's stress screens start from the explicit all-to-one-card example. */
const demoWorkspace = () => workspace(demoProfile(), true, { stressBase: "concentrate" });

function personalWorkspace(): Workspace {
  const asOf = todayInIndia();
  const blank = blankProfile();
  return workspace(
    { ...blank, asOf, draft: { ...blank.draft, initiateOn: asOf }, stress: { ...blank.stress, emergency: { on: addDays(asOf, 3), amount: "0" } } },
    false,
    { form: emptyForm() },
  );
}

function read(): Saved {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Saved) : { active: null };
  } catch {
    return { active: null };
  }
}

interface Store {
  booting: boolean;
  bootError: string | null;
  expired: boolean;
  dataSet: DataSet | null;
  ws: Workspace | null;
  /** The active scenario, once it is complete enough to calculate. */
  profile: WireProfile | null;
  sim: Sim;
  today: string;
  plans: PlanSummary[];
  scores: ScoreEntry[];
  setPlans: (plans: PlanSummary[]) => void;
  setScores: (scores: ScoreEntry[]) => void;
  refreshPlans: () => Promise<void>;
  loadDemo: () => Promise<void>;
  startPersonal: () => void;
  /** Changes workspace state without creating an undo step. */
  patch: (change: Partial<Workspace>) => void;
  /** Changes the active plan and remembers the previous one for Undo. */
  apply: (change: (p: WireProfile) => WireProfile, extra?: Partial<Workspace>) => void;
  /** Edits a setting such as the review date: part of the plan, not a trial. */
  edit: (change: (p: WireProfile) => WireProfile) => void;
  undo: () => void;
  resetPlan: () => void;
  finish: (profile: WireProfile, form: Form) => void;
  /** Starts a new version of a saved plan in the workspace it came from. */
  openPlan: (dataSet: DataSet, profile: WireProfile, extra: Partial<Workspace>) => void;
  resetDemo: () => Promise<void>;
  clearPersonal: () => Promise<void>;
  clearAll: () => Promise<void>;
  restart: () => Promise<void>;
  expire: () => void;
}

const Context = createContext<Store | null>(null);

export function useStore(): Store {
  const store = useContext(Context);
  if (!store) throw new Error("useStore must be used inside StoreProvider");
  return store;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved>({ active: null });
  const [boot, setBoot] = useState<{ booting: boolean; error: string | null }>({ booting: true, error: null });
  const [expired, setExpired] = useState(false);
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [scores, setScores] = useState<ScoreEntry[]>([]);
  const booted = useRef(false);

  const connect = useCallback(async (fresh: boolean) => {
    setBoot({ booting: true, error: null });
    try {
      const data = await api.session("resume");
      setPlans(data.plans);
      setScores(data.scores);
      // A new session cannot own the previous one's data, so its entries are not carried over.
      setSaved(fresh || data.expired ? { active: null } : read());
      setExpired(false);
      setBoot({ booting: false, error: null });
    } catch (e) {
      setBoot({ booting: false, error: e instanceof Error ? e.message : "Could not start a session." });
    }
  }, []);

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    queueMicrotask(() => void connect(false));
  }, [connect]);

  useEffect(() => {
    if (boot.booting || boot.error) return;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch {
      // Private browsing can block storage. The app still works without it.
    }
  }, [saved, boot]);

  const dataSet = saved.active;
  const ws = (dataSet && saved[dataSet]) || null;
  const profile = ws?.ready ? ws.profile : null;
  const expire = useCallback(() => setExpired(true), []);
  const sim = useSim(boot.booting ? null : profile, expire);

  const change = useCallback((fn: (w: Workspace) => Workspace) => {
    setSaved((s) => (s.active && s[s.active] ? { ...s, [s.active]: fn(s[s.active]!) } : s));
  }, []);

  const actions = useMemo(() => {
    const guard = async (work: () => Promise<void>) => {
      try {
        await work();
      } catch (e) {
        if ((e as { status?: number }).status === 401) setExpired(true);
        else throw e;
      }
    };
    const adopt = (data: { plans: PlanSummary[]; scores: ScoreEntry[] }) => {
      setPlans(data.plans);
      setScores(data.scores);
    };
    return {
      patch: (next: Partial<Workspace>) => change((w) => ({ ...w, ...next })),
      apply: (fn: (p: WireProfile) => WireProfile, extra: Partial<Workspace> = {}) =>
        change((w) => synced({ ...w, history: [...w.history.slice(-19), w.profile], profile: fn(w.profile), ...extra })),
      edit: (fn: (p: WireProfile) => WireProfile) =>
        // The history gets the setting too, so that Undo never reverts it along with a trial.
        change((w) => ({ ...w, profile: fn(w.profile), original: fn(w.original), history: w.history.map(fn) })),
      undo: () =>
        change((w) => (w.history.length ? synced({ ...w, profile: w.history.at(-1)!, history: w.history.slice(0, -1), splitTrial: null }) : w)),
      resetPlan: () => change((w) => synced({ ...w, profile: w.original, history: [...w.history.slice(-19), w.profile], splitTrial: null })),
      finish: (next: WireProfile, form: Form) =>
        setSaved((s) => ({
          ...s,
          active: "personal",
          // Reset to original returns to these details with salary on time and no extra expense.
          personal: { ...workspace(next, true, { form, original: withoutShocks(next) }), savedSignature: s.personal?.savedSignature ?? null, parentPlan: s.personal?.parentPlan ?? null },
        })),
      openPlan: (target: DataSet, next: WireProfile, extra: Partial<Workspace>) =>
        setSaved((s) => ({ ...s, active: target, [target]: workspace(next, true, extra) })),
      loadDemo: async () => {
        setSaved((s) => ({ ...s, active: "demo", demo: s.demo ?? demoWorkspace() }));
        await guard(async () => adopt(await api.session("load_demo")));
      },
      startPersonal: () => setSaved((s) => ({ ...s, active: "personal", personal: s.personal ?? personalWorkspace() })),
      refreshPlans: () => guard(async () => setPlans((await api.plans()).plans)),
      resetDemo: () =>
        guard(async () => {
          adopt(await api.session("reset_demo"));
          setSaved((s) => ({ ...s, active: "demo", demo: demoWorkspace() }));
        }),
      clearPersonal: () =>
        guard(async () => {
          adopt(await api.session("clear_personal"));
          setSaved((s) => ({ active: s.demo ? "demo" : null, demo: s.demo }));
        }),
      clearAll: () =>
        guard(async () => {
          adopt(await api.session("clear_session"));
          clearCalculations();
          setSaved({ active: null });
        }),
      restart: async () => {
        clearCalculations();
        await connect(true);
      },
    };
  }, [change, connect]);

  const today = dataSet === "demo" ? DEMO_AS_OF : todayInIndia();
  const value = useMemo<Store>(
    () => ({
      booting: boot.booting,
      bootError: boot.error,
      expired,
      dataSet,
      ws,
      profile,
      sim,
      today,
      plans: plans.filter((p) => p.dataSet === dataSet),
      scores: scores.filter((s) => s.dataSet === dataSet),
      setPlans,
      setScores,
      expire,
      ...actions,
    }),
    [boot, expired, dataSet, ws, profile, sim, today, plans, scores, expire, actions],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}
