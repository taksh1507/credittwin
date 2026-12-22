// Browser-side calls to the five server routes, with typed responses.
import type { planProgress } from "@/domain/evidence";
import type { Wire, WireProfile } from "@/domain/schema";
import type { SimulationResult } from "@/domain/simulate";
import type { Payment, Profile } from "@/domain/types";

export type Result = Wire<SimulationResult>;
export type WirePath = Result["candidate"];

export interface PlanSummary {
  id: string;
  parentId: string | null;
  revision: number;
  label: string;
  schedule: string;
  totalPaise: string;
  createdAt: string;
  observations: number;
}

export interface PlanDetail extends Omit<PlanSummary, "observations"> {
  engineVersion: string;
  reportingRuleVersion: string;
  input: Wire<Profile>;
  result: { actions: Wire<Payment>[]; path: WirePath | null; warnings: string[]; assumptions: string[] };
  progress: Wire<ReturnType<typeof planProgress>>;
}

export interface DemoResponse {
  expired: boolean;
  expiresAt: string;
  profile: WireProfile;
  plans: PlanSummary[];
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

async function call<T>(url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: body === undefined ? "GET" : "POST",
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

export const api = {
  demo: (action: "resume" | "reset_draft" | "blank_draft" | "clear_session") => call<DemoResponse>("/api/demo", { action }),
  simulate: (profile: WireProfile, signal?: AbortSignal) => call<Result>("/api/simulate", { profile }, signal),
  savePlan: (body: unknown) => call<{ id: string; plan: PlanDetail }>("/api/plans", body),
  plan: (id: string) => call<PlanDetail>(`/api/plans/${id}`),
  observe: (id: string, body: unknown) => call<PlanDetail>(`/api/plans/${id}/observations`, body),
};

export const newKey = () => crypto.randomUUID();
