import { handle, json, readBody } from "@/server/http";
import { createPlan, getPlan, listPlans, planRequestSchema } from "@/server/plans";
import { requireSession } from "@/server/session";

export const dynamic = "force-dynamic";

export const GET = handle(async (request: Request) => {
  const session = await requireSession(request);
  return json({ plans: await listPlans(session.id) });
});

export const POST = handle(async (request: Request) => {
  const session = await requireSession(request);
  const body = await readBody(request, planRequestSchema);
  const { id, created } = await createPlan(session.id, body);
  return json({ id, plan: await getPlan(session.id, id) }, created ? 201 : 200);
});
