// A tiny cookie-keeping client that calls the real route handlers against the real test database.
import { POST as demo } from "@/app/api/demo/route";
import { POST as observe } from "@/app/api/plans/[id]/observations/route";
import { GET as readPlan } from "@/app/api/plans/[id]/route";
import { POST as savePlan } from "@/app/api/plans/route";
import { POST as simulate } from "@/app/api/simulate/route";
import { sampleProfile } from "@/domain/sample";

const BASE = "http://localhost:3100";

export class Client {
  cookie = "";

  private request(path: string, body?: unknown, headers: Record<string, string> = {}) {
    return new Request(`${BASE}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { host: "localhost:3100", ...(body === undefined ? {} : { "content-type": "application/json" }), cookie: this.cookie, ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
  }

  private async read(response: Response) {
    const set = response.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0];
    return { status: response.status, headers: response.headers, body: await response.json() };
  }

  async demo(action = "resume", headers?: Record<string, string>) {
    return this.read(await demo(this.request("/api/demo", { action }, headers)));
  }
  async simulate(body: unknown) {
    return this.read(await simulate(this.request("/api/simulate", body)));
  }
  async save(body: unknown) {
    return this.read(await savePlan(this.request("/api/plans", body)));
  }
  async plan(id: string) {
    return this.read(await readPlan(this.request(`/api/plans/${id}`), { params: Promise.resolve({ id }) }));
  }
  async observe(id: string, body: unknown) {
    return this.read(await observe(this.request(`/api/plans/${id}/observations`, body), { params: Promise.resolve({ id }) }));
  }
}

let counter = 0;
export const newKey = () => `test-key-${Date.now()}-${counter++}`;

export function balancedProfile() {
  const profile = sampleProfile();
  profile.draft = { initiateOn: "2026-12-22", total: "1500000", byCard: { A: "1250000", B: "250000" } };
  return profile;
}

export const planBody = (extra: Record<string, unknown> = {}) => ({
  profile: balancedProfile(),
  schedule: "cycle",
  label: "Balanced early payment",
  idempotencyKey: newKey(),
  ...extra,
});
