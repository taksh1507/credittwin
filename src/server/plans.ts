// Plan persistence: server recalculation, immutable snapshots, ownership and idempotency.
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { actionProgress, observationProblem, observationSchema, planProgress, type StoredObservation } from "@/domain/evidence";
import { sum } from "@/domain/money";
import { dataSetSchema } from "@/domain/scores";
import { parseProfile, profileSchema, toWire } from "@/domain/schema";
import { simulate } from "@/domain/simulate";
import type { Payment, Profile } from "@/domain/types";
import { db } from "./db";
import { ApiError, hashRequest } from "./http";

const key = z.string().regex(/^[A-Za-z0-9_-]{8,80}$/, "Invalid idempotency key");

export const planRequestSchema = z.object({
  profile: profileSchema,
  schedule: z.enum(["required", "cycle", "wait", "target"]),
  label: z.string().trim().min(1).max(80),
  parentPlanId: z.uuid().nullable().default(null),
  idempotencyKey: key,
  dataSet: dataSetSchema.default("personal"),
});

export const observationRequestSchema = z.object({ idempotencyKey: key, observation: observationSchema });

const notFound = () => new ApiError(404, "not_found", "That plan was not found in this session.");

/** JSON keeps money as decimal strings; this restores the validated input to BigInt form. */
const storedProfile = (input: Prisma.JsonValue): Profile => parseProfile(input);

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

export async function createPlan(sessionId: string, request: z.output<typeof planRequestSchema>) {
  const { idempotencyKey, ...content } = request;
  const requestHash = hashRequest(content);
  const replay = async () => {
    const existing = await db.plan.findUnique({ where: { sessionId_idempotencyKey: { sessionId, idempotencyKey } } });
    if (!existing) return null;
    if (existing.requestHash !== requestHash)
      throw new ApiError(409, "idempotency_conflict", "This save key was already used for a different plan. Save again.");
    return { id: existing.id, created: false };
  };
  const previous = await replay();
  if (previous) return previous;

  let parent: { id: string; revision: number } | null = null;
  if (request.parentPlanId) {
    parent = await db.plan.findFirst({ where: { id: request.parentPlanId, sessionId }, select: { id: true, revision: true } });
    if (!parent) throw notFound();
  }
  if ((await db.plan.count({ where: { sessionId } })) >= 50)
    throw new ApiError(429, "plan_limit", "This demo session holds at most 50 plans. Clear the session to start again.");

  const profile = request.profile as unknown as Profile;
  const result = simulate(profile); // always recalculated here; nothing computed by the client is trusted
  const path = { required: result.candidate, cycle: result.cycle, wait: result.wait, target: null }[request.schedule];
  const actions: Payment[] = path ? path.payments : result.target.schedule;
  if (request.schedule === "target" && !["feasible", "not_by_date"].includes(result.target.status))
    throw new ApiError(422, "validation_failed", "This target has no feasible schedule to save.", { schedule: "No feasible target schedule" });

  const snapshot = {
    schedule: request.schedule,
    actions,
    path: path ?? null,
    health: result.health,
    capacity: result.capacity,
    target: result.target,
    timing: result.timing,
    warnings: result.warnings,
    assumptions: result.assumptions,
    trace: result.trace,
  };

  try {
    const plan = await db.plan.create({
      data: {
        sessionId,
        dataSet: request.dataSet,
        parentId: parent?.id ?? null,
        revision: parent ? parent.revision + 1 : 1,
        label: request.label,
        schedule: request.schedule,
        idempotencyKey,
        requestHash,
        engineVersion: result.engineVersion,
        reportingRuleVersion: result.reportingRuleVersion,
        inputVersion: 1,
        asOf: profile.asOf,
        openingCashPaise: profile.openingCash,
        reservePaise: profile.reserve,
        totalPaise: actions.reduce((a, p) => a + p.amount, 0n),
        input: toWire(profile) as unknown as Prisma.InputJsonValue,
        result: toWire(snapshot) as unknown as Prisma.InputJsonValue,
        actions: {
          create: actions.map((a) => ({ actionId: a.id, cardId: a.cardId, kind: a.kind, amountPaise: a.amount, initiateOn: a.initiateOn, postOn: a.postOn, reason: a.reason })),
        },
      },
    });
    return { id: plan.id, created: true };
  } catch (error) {
    // Two identical requests raced: the unique constraint let one through. Return that one.
    if (isUniqueViolation(error)) {
      const winner = await replay();
      if (winner) return winner;
    }
    throw error;
  }
}

export async function listPlans(sessionId: string) {
  const plans = await db.plan.findMany({
    where: { sessionId },
    orderBy: { createdAt: "desc" },
    include: { actions: true, observations: true },
  });
  return plans.map((p) => {
    const progress = actionProgress(paymentsOf(p), observationsOf(p));
    const input = p.input as { stress?: { delayDays?: number; emergency?: { amount?: string } }; cards?: unknown[] };
    const next = progress.filter((a) => a.remainingToInitiate > 0n).map((a) => a.initiateOn).sort()[0] ?? null;
    return {
      id: p.id,
      parentId: p.parentId,
      dataSet: p.dataSet,
      revision: p.revision,
      label: p.label,
      schedule: p.schedule,
      totalPaise: p.totalPaise.toString(),
      createdAt: p.createdAt.toISOString(),
      observations: p.observations.length,
      cardCount: new Set(p.actions.map((a) => a.cardId)).size,
      paidPaise: sum(progress.map((a) => a.initiated)).toString(),
      postedPaise: sum(progress.map((a) => a.posted)).toString(),
      actionCount: progress.length,
      actionsPaid: progress.filter((a) => a.remainingToInitiate === 0n).length,
      nextOn: next,
      delayDays: input.stress?.delayDays ?? 0,
      expensePaise: input.stress?.emergency?.amount ?? "0",
    };
  });
}

/** Removes a plan, its evidence, and the later versions that were revised from it. */
export async function deletePlan(sessionId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw notFound();
  const all = await db.plan.findMany({ where: { sessionId }, select: { id: true, parentId: true } });
  if (!all.some((p) => p.id === id)) throw notFound();
  const doomed = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const p of all)
      if (p.parentId && doomed.has(p.parentId) && !doomed.has(p.id)) {
        doomed.add(p.id);
        grew = true;
      }
  }
  await db.plan.deleteMany({ where: { sessionId, id: { in: [...doomed] } } });
}

type PlanRecord = Prisma.PlanGetPayload<{ include: { actions: true; observations: true } }>;

const paymentsOf = (plan: PlanRecord): Payment[] =>
  [...plan.actions]
    .sort((a, b) => a.initiateOn.localeCompare(b.initiateOn) || a.cardId.localeCompare(b.cardId))
    .map((a) => ({ id: a.actionId, cardId: a.cardId, amount: a.amountPaise, initiateOn: a.initiateOn, postOn: a.postOn, kind: a.kind as Payment["kind"], reason: a.reason }));

const observationsOf = (plan: PlanRecord): StoredObservation[] =>
  plan.observations.map((o) => ({ id: o.id, seq: o.seq, createdAt: o.createdAt.toISOString(), data: observationSchema.parse(o.payload) }));

export async function getPlan(sessionId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw notFound();
  const plan = await db.plan.findFirst({ where: { id, sessionId }, include: { actions: true, observations: true } });
  if (!plan) throw notFound(); // unowned and missing plans look identical
  const profile = storedProfile(plan.input);
  const progress = planProgress(profile, paymentsOf(plan), observationsOf(plan));
  return {
    id: plan.id,
    dataSet: plan.dataSet,
    parentId: plan.parentId,
    revision: plan.revision,
    label: plan.label,
    schedule: plan.schedule,
    engineVersion: plan.engineVersion,
    reportingRuleVersion: plan.reportingRuleVersion,
    createdAt: plan.createdAt.toISOString(),
    totalPaise: plan.totalPaise.toString(),
    input: plan.input,
    result: plan.result,
    progress: toWire(progress),
  };
}

export async function addObservation(sessionId: string, planId: string, request: z.output<typeof observationRequestSchema>) {
  if (!z.uuid().safeParse(planId).success) throw notFound();
  const requestHash = hashRequest(request.observation);

  const created = await db.$transaction(async (tx) => {
    // Lock the plan row so concurrent writes see each other's amounts and sequence numbers.
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Plan" WHERE "id" = ${planId} AND "sessionId" = ${sessionId} FOR UPDATE`;
    if (!locked.length) throw notFound();
    const plan = await tx.plan.findUniqueOrThrow({ where: { id: planId }, include: { actions: true, observations: true } });
    const existing = plan.observations.find((o) => o.idempotencyKey === request.idempotencyKey);
    if (existing) {
      if (existing.requestHash !== requestHash)
        throw new ApiError(409, "idempotency_conflict", "This save key was already used for different evidence. Save again.");
      return false;
    }
    if (plan.observations.length >= 200) throw new ApiError(429, "observation_limit", "This plan has reached 200 observations.");

    const data = request.observation;
    const problem = observationProblem(storedProfile(plan.input), paymentsOf(plan), observationsOf(plan), data);
    if (problem) throw new ApiError(422, "validation_failed", problem.message, { [problem.field]: problem.message });
    await tx.observation.create({
      data: {
        planId,
        seq: plan.observations.length + 1,
        type: data.type,
        idempotencyKey: request.idempotencyKey,
        requestHash,
        amountPaise: "amount" in data ? data.amount : "balance" in data ? data.balance : null,
        payload: toWire(data) as unknown as Prisma.InputJsonValue,
      },
    });
    return true;
  });

  return { created, plan: await getPlan(sessionId, planId) };
}
