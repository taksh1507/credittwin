import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { ENGINE_VERSION } from "@/domain/simulate";
import { balancedProfile, Client, newKey, planBody } from "./client";

beforeAll(async () => {
  if (!process.env.DATABASE_URL?.includes("_test")) throw new Error("Run through `npm run test:integration` only");
  await db.session.deleteMany();
});
afterAll(() => db.$disconnect());

async function started() {
  const client = new Client();
  await client.demo();
  return client;
}

async function savedPlan() {
  const client = await started();
  const saved = await client.save(planBody());
  return { client, id: saved.body.id as string, plan: saved.body.plan };
}

const balance = (cardId: string, amount: string, reportedOn: string, viewedOn: string) => ({
  idempotencyKey: newKey(),
  observation: { type: "balance", cardId, balance: amount, reportedOn, viewedOn, source: "Sample report" },
});

describe("sessions", () => {
  it("issues a private HttpOnly cookie and stores only its digest", async () => {
    const client = new Client();
    const res = await client.demo();
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Strict; Max-Age=604800/);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const token = client.cookie.split("=")[1];
    const sessions = await db.session.findMany();
    expect(sessions.some((s) => s.tokenDigest === token)).toBe(false);
    expect(res.body.profile.displayName).toBe("Asha");
  });

  it("rejects expired sessions and reports expiry on resume", async () => {
    const client = await started();
    await db.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await client.simulate({ profile: balancedProfile() });
    expect([res.status, res.body.error.code]).toEqual([401, "session_expired"]);
    expect((await client.demo()).body.expired).toBe(true);
  });

  it("rejects cross-origin mutations and oversized bodies", async () => {
    const client = await started();
    expect((await client.demo("resume", { origin: "https://evil.example" })).status).toBe(403);
    expect((await client.simulate(JSON.stringify({ pad: "x".repeat(70_000) }))).status).toBe(413);
    expect((await client.simulate("{not json")).status).toBe(400);
  });

  it("keeps plans on draft reset and removes them only when the session is cleared", async () => {
    const { client, id } = await savedPlan();
    expect((await client.demo("reset_draft")).body.plans).toHaveLength(1);
    expect((await client.demo("clear_session")).body.plans).toHaveLength(0);
    expect((await client.plan(id)).status).toBe(404);
  });
});

describe("simulation", () => {
  it("returns field errors and writes nothing", async () => {
    const client = await started();
    const profile = balancedProfile();
    profile.draft.byCard.A = "9999999999";
    const before = await db.plan.count();
    const res = await client.simulate({ profile });
    expect(res.status).toBe(422);
    expect(res.body.error.fields["profile.draft.byCard.A"]).toContain("more than the card balance");
    expect(await db.plan.count()).toBe(before);
  });
});

describe("saving plans", () => {
  it("recalculates on the server and ignores client-supplied results", async () => {
    const client = await started();
    const res = await client.save(planBody({ result: { path: { totalPaid: "1" } }, totalPaise: "1" }));
    expect(res.status).toBe(201);
    expect(res.body.plan.totalPaise).toBe("5500000");
    expect(res.body.plan.result.path.totalPaid).toBe("5500000");
    const stored = await db.plan.findUniqueOrThrow({ where: { id: res.body.id }, include: { actions: true } });
    expect(stored.totalPaise).toBe(5500000n);
    expect(stored.actions.map((a) => a.amountPaise).sort()).toEqual([1250000n, 2000000n, 2000000n, 250000n].sort());
  });

  it("returns the original for a retried key and conflicts on a different payload", async () => {
    const client = await started();
    const body = planBody();
    const first = await client.save(body);
    const retry = await client.save(body);
    expect([retry.status, retry.body.id]).toEqual([200, first.body.id]);
    const clash = await client.save({ ...body, label: "Something else" });
    expect([clash.status, clash.body.error.code]).toEqual([409, "idempotency_conflict"]);
  });

  it("creates one record for simultaneous duplicate requests", async () => {
    const client = await started();
    const body = planBody();
    const results = await Promise.all(Array.from({ length: 6 }, () => client.save(body)));
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await db.plan.count({ where: { idempotencyKey: body.idempotencyKey } })).toBe(1);
  });

  it("links revisions and leaves the parent unchanged", async () => {
    const { client, id, plan } = await savedPlan();
    const profile = balancedProfile();
    profile.draft = { initiateOn: "2026-12-22", total: "1000000", byCard: { A: "850000", B: "150000" } };
    const child = await client.save(planBody({ profile, parentPlanId: id, label: "Smaller" }));
    expect([child.body.plan.parentId, child.body.plan.revision]).toEqual([id, 2]);
    expect((await client.plan(id)).body.result).toEqual(plan.result);
  });

  it("refuses to update saved forecasts at the database level", async () => {
    const { id } = await savedPlan();
    await expect(db.plan.update({ where: { id }, data: { label: "edited" } })).rejects.toThrow();
  });

  it("persists across a new database connection", async () => {
    const { id } = await savedPlan();
    const fresh = new PrismaClient();
    const plan = await fresh.plan.findUnique({ where: { id } });
    expect(plan?.engineVersion).toBe(ENGINE_VERSION);
    await fresh.$disconnect();
  });
});

describe("isolation", () => {
  it("makes other sessions' plans look exactly like missing ones", async () => {
    const { id } = await savedPlan();
    const stranger = await started();
    const read = await stranger.plan(id);
    const missing = await stranger.plan("00000000-0000-4000-8000-000000000000");
    expect([read.status, read.body]).toEqual([404, missing.body]);
    expect((await stranger.observe(id, balance("A", "1", "2026-12-23", "2026-12-28"))).status).toBe(404);
    expect((await stranger.save(planBody({ parentPlanId: id }))).status).toBe(404);
    expect((await stranger.demo()).body.plans).toHaveLength(0);
  });
});

describe("observations", () => {
  const post = (actionId: string, amount: string, type: "initiation" | "posting", on: string) => ({
    idempotencyKey: newKey(),
    observation: { type, actionId, amount, on },
  });

  it("tracks initiation and partial posting, and blocks over-posting", async () => {
    const { client, id } = await savedPlan();
    const action = "draft-A-2026-12-22";
    const early = await client.observe(id, post(action, "1250000", "posting", "2026-12-23"));
    expect([early.status, early.body.error.fields.amount]).toEqual([422, "Record the payment as started first"]);
    expect((await client.observe(id, post(action, "1250000", "initiation", "2026-12-22"))).status).toBe(201);
    expect((await client.observe(id, post(action, "100", "initiation", "2026-12-22"))).status).toBe(422);
    const partial = await client.observe(id, post(action, "150000", "posting", "2026-12-23"));
    const progress = partial.body.progress.actions.find((a: { actionId: string }) => a.actionId === action);
    expect([progress.status, progress.remainingToPost]).toEqual(["partly_posted", "1100000"]);
    expect(partial.body.progress.cards[0].minimum).toBe("pending");
    expect((await client.observe(id, post(action, "1100001", "posting", "2026-12-23"))).status).toBe(422);
  });

  it("distinguishes match, awaiting data, stale and discrepancy without rewriting the forecast", async () => {
    const { client, id, plan } = await savedPlan();
    for (const [card, amount] of [["A", "1250000"], ["B", "250000"]]) {
      await client.observe(id, post(`draft-${card}-2026-12-22`, amount, "initiation", "2026-12-22"));
      await client.observe(id, post(`draft-${card}-2026-12-22`, amount, "posting", "2026-12-23"));
    }
    await client.observe(id, balance("A", "2750000", "2026-12-23", "2026-12-28"));
    await client.observe(id, balance("B", "3000000", "2026-12-16", "2026-12-28"));
    await client.observe(id, balance("B", "3000000", "2026-12-16", "2027-01-01"));
    const last = await client.observe(id, balance("B", "2900000", "2026-12-23", "2027-01-01"));
    const balances = last.body.progress.timeline.filter((t: { data: { type: string } }) => t.data.type === "balance");
    expect(balances.map((t: { assessment: { status: string } }) => t.assessment.status)).toEqual(["match", "await_newer", "stale_check", "discrepancy"]);
    expect(balances[3].assessment.difference).toBe("150000");
    expect(last.body.result).toEqual(plan.result);
    expect(last.body.progress.cards[0].minimum).toBe("met");
    expect(last.body.progress.usage.observed.balance).toBe("5650000");
  });

  it("marks unconfirmed postings as pending", async () => {
    const { client, id } = await savedPlan();
    const res = await client.observe(id, balance("A", "4000000", "2026-12-23", "2026-12-28"));
    expect(res.body.progress.timeline[0].assessment.status).toBe("pending_posting");
  });

  it("flags a loan shown active after closure and compares only same-bureau scores", async () => {
    const { client, id } = await savedPlan();
    const loan = (status: string, reportedOn: string) => ({ idempotencyKey: newKey(), observation: { type: "loan_status", loan: "Bike loan", status, reportedOn, viewedOn: "2027-01-10", source: "Sample" } });
    await client.observe(id, loan("closed", "2026-12-20"));
    const flagged = await client.observe(id, loan("active", "2026-12-31"));
    expect(flagged.body.progress.timeline[1].assessment.status).toBe("review_flag");
    const score = (value: number, bureau: string) => ({ idempotencyKey: newKey(), observation: { type: "score", value, bureau, observedOn: "2027-01-10" } });
    await client.observe(id, score(720, "CIBIL"));
    const other = await client.observe(id, score(760, "Experian"));
    expect(other.body.progress.timeline.at(-1).assessment.message).toContain("Only later Experian scores");
  });

  it("appends once for a retried key, conflicts on reuse and rejects updates", async () => {
    const { client, id } = await savedPlan();
    const body = balance("A", "2750000", "2026-12-23", "2026-12-28");
    const results = await Promise.all([client.observe(id, body), client.observe(id, body), client.observe(id, body)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 200, 201]);
    expect(await db.observation.count({ where: { planId: id } })).toBe(1);
    const clash = await client.observe(id, { ...body, observation: { ...body.observation, balance: "1" } });
    expect(clash.status).toBe(409);
    await expect(db.observation.updateMany({ where: { planId: id }, data: { seq: 9 } })).rejects.toThrow();
  });
});
