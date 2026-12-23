// Browser-side calls to the server routes, with typed responses.
import type { planProgress } from "@/domain/evidence";
import type { Wire, WireProfile } from "@/domain/schema";
import type { DataSet, ScoreEntry } from "@/domain/scores";
import type { SimulationResult } from "@/domain/simulate";
import type { Payment, Profile } from "@/domain/types";

export type Result = Wire<SimulationResult>;
export type WirePath = Result["candidate"];

export interface PlanSummary {
  id: string;
  parentId: string | null;
  dataSet: DataSet;
  revision: number;
  label: string;
  schedule: string;
  totalPaise: string;
  createdAt: string;
  observations: number;
  cardCount: number;
  paidPaise: string;
  postedPaise: string;
  actionCount: number;
  actionsPaid: number;
  nextOn: string | null;
  delayDays: number;
  expensePaise: string;
}

export interface PlanDetail {
  id: string;
  parentId: string | null;
  dataSet: DataSet;
  revision: number;
  label: string;
  schedule: string;
  totalPaise: string;
  createdAt: string;
  engineVersion: string;
  reportingRuleVersion: string;
  input: Wire<Profile>;
  result: { actions: Wire<Payment>[]; path: WirePath | null; warnings: string[]; assumptions: string[] };
  progress: Wire<ReturnType<typeof planProgress>>;
}

export interface SessionResponse {
  expired: boolean;
  expiresAt: string;
  profile: WireProfile;
  plans: PlanSummary[];
  scores: ScoreEntry[];
}

export type SessionAction = "resume" | "reset_draft" | "blank_draft" | "clear_session" | "load_demo" | "reset_demo" | "clear_personal";

export interface ScoreInput {
  dataSet: DataSet;
  bureau: string;
  reportDate: string;
  score: number;
  replace?: boolean;
}

export class RequestError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

async function call<T>(url: string, method: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
      cache: "no-store",
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new RequestError("Could not reach the server. Check that it is running, then retry.", 0, "network");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new RequestError(data?.error?.message ?? "The server returned an unexpected response.", response.status, data?.error?.code ?? "unknown", data?.error?.fields);
  return data as T;
}

type Scores = { scores: ScoreEntry[] };

export const api = {
  session: (action: SessionAction) => call<SessionResponse>("/api/demo", "POST", { action }),
  simulate: (profile: WireProfile, signal?: AbortSignal) => call<Result>("/api/simulate", "POST", { profile }, signal),
  savePlan: (body: unknown) => call<{ id: string; plan: PlanDetail }>("/api/plans", "POST", body),
  plans: () => call<{ plans: PlanSummary[] }>("/api/plans", "GET"),
  plan: (id: string) => call<PlanDetail>(`/api/plans/${id}`, "GET"),
  deletePlan: (id: string) => call<{ plans: PlanSummary[] }>(`/api/plans/${id}`, "DELETE"),
  observe: (id: string, body: unknown) => call<PlanDetail>(`/api/plans/${id}/observations`, "POST", body),
  createScore: (body: ScoreInput) => call<Scores>("/api/scores", "POST", body),
  updateScore: (id: string, body: ScoreInput) => call<Scores>(`/api/scores/${id}`, "PUT", body),
  deleteScore: (id: string) => call<Scores>(`/api/scores/${id}`, "DELETE"),
};

export const newKey = () => crypto.randomUUID();
