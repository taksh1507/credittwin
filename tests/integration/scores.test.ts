import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DELETE as removePlan } from "@/app/api/plans/[id]/route";
import { DELETE as removeScore, PUT as editScore } from "@/app/api/scores/[id]/route";
import { POST as addScore } from "@/app/api/scores/route";
import { BUREAU } from "@/domain/scores";
import { db } from "@/server/db";
import { Client, newKey, planBody } from "./client";

beforeAll(() => {
  if (!process.env.DATABASE_URL?.includes("_test")) throw new Error("Run through `npm run test:integration` only");
});
afterAll(() => db.$disconnect());

const BASE = "http://localhost:3100";
const request = (client: Client, method: string, path: string, body?: unknown) =>
  new Request(`${BASE}${path}`, {
    method,
    headers: { host: "localhost:3100", "content-type": "application/json", cookie: client.cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const read = async (response: Response) => ({ status: response.status, body: await response.json() });
const context = (id: string) => ({ params: Promise.resolve({ id }) });

const entry = (extra: Record<string, unknown> = {}) => ({ dataSet: "personal", bureau: BUREAU, reportDate: "2026-09-01", score: 701, ...extra });
const create = async (client: Client, body: unknown) => read(await addScore(request(client, "POST", "/api/scores", body)));
const update = async (client: Client, id: string, body: unknown) => read(await editScore(request(client, "PUT", `/api/scores/${id}`, body), context(id)));
const remove = async (client: Client, id: string) => read(await removeScore(request(client, "DELETE", `/api/scores/${id}`), context(id)));
const dropPlan = async (client: Client, id: string) => read(await removePlan(request(client, "DELETE", `/api/plans/${id}`), context(id)));

async function started(action = "resume") {
  const client = new Client();
  await client.demo(action);
  return client;
}

describe("score entries", () => {
  it("creates, edits and deletes within one session", async () => {
    const client = await started();
    const made = await create(client, entry());
    expect(made.status).toBe(201);
    const id = made.body.scores[0].id as string;
    expect((await update(client, id, entry({ score: 705 }))).body.scores).toMatchObject([{ score: 705 }]);
    expect((await remove(client, id)).body.scores).toEqual([]);
  });

  it("asks before overwriting an entry of the same date, and a retry is harmless", async () => {
    const client = await started();
    await create(client, entry());
    expect((await create(client, entry())).status).toBe(200);
    const clash = await create(client, entry({ score: 750 }));
    expect([clash.status, clash.body.error.code]).toEqual([409, "duplicate_date"]);
    expect((await create(client, entry({ score: 750, replace: true }))).body.scores).toMatchObject([{ score: 750 }]);
  });

  it("rejects future dates and impossible scores", async () => {
    const client = await started();
    for (const bad of [{ reportDate: "2999-01-01" }, { score: 950 }, { score: "701" }])
      expect((await create(client, entry(bad))).status, JSON.stringify(bad)).toBe(422);
    expect(await db.scoreEntry.count({ where: { reportDate: "2999-01-01" } })).toBe(0);
  });

  it("hides another session's entry", async () => {
    const owner = await started();
    const id = (await create(owner, entry())).body.scores[0].id as string;
    const other = await started();
    expect((await update(other, id, entry({ score: 800 }))).status).toBe(404);
    expect((await remove(other, id)).status).toBe(404);
  });
});

describe("demo and personal data", () => {
  it("seeds sample scores only on request and resets each set on its own", async () => {
    const client = await started();
    expect((await client.demo()).body.scores).toEqual([]);
    expect((await client.demo("load_demo")).body.scores.map((s: { score: number }) => s.score)).toEqual([709, 714, 712, 718]);
    await create(client, entry());
    await client.save(planBody({ dataSet: "demo", idempotencyKey: newKey() }));
    await client.save(planBody({ dataSet: "personal", idempotencyKey: newKey() }));

    const reset = await client.demo("reset_demo");
    expect(reset.body.plans.map((p: { dataSet: string }) => p.dataSet)).toEqual(["personal"]);
    expect(reset.body.scores).toHaveLength(5);

    const cleared = await client.demo("clear_personal");
    expect(cleared.body.plans).toEqual([]);
    expect(cleared.body.scores.every((s: { dataSet: string }) => s.dataSet === "demo")).toBe(true);
  });
});

describe("plans and corrections", () => {
  it("withdraws a payment record without erasing it", async () => {
    const client = await started();
    const saved = await client.save(planBody());
    const action = saved.body.plan.result.actions[0];
    const observe = (observation: Record<string, unknown>) => client.observe(saved.body.id, { idempotencyKey: newKey(), observation });
    const paid = await observe({ type: "initiation", actionId: action.id, amount: action.amount, on: action.initiateOn });
    const record = paid.body.progress.timeline[0];
    const withdrawn = await observe({ type: "reversal", targetId: record.id });
    expect(withdrawn.body.progress.actions.find((a: { actionId: string }) => a.actionId === action.id).initiated).toBe("0");
    expect(withdrawn.body.progress.timeline).toHaveLength(2);
    expect((await observe({ type: "reversal", targetId: record.id })).status).toBe(422);
  });

  it("deletes only the owner's plan, with its later versions", async () => {
    const client = await started();
    const first = await client.save(planBody());
    await client.save(planBody({ parentPlanId: first.body.id, idempotencyKey: newKey() }));
    expect((await dropPlan(await started(), first.body.id)).status).toBe(404);
    expect((await dropPlan(client, first.body.id)).status).toBe(200);
    expect((await client.demo()).body.plans).toEqual([]);
  });
});
