import { assertSameOrigin, handle, json } from "@/server/http";
import { deletePlan, getPlan, listPlans } from "@/server/plans";
import { requireSession } from "@/server/session";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const GET = handle(async (request: Request, context: Context) => {
  const session = await requireSession(request);
  return json(await getPlan(session.id, (await context.params).id));
});

export const DELETE = handle(async (request: Request, context: Context) => {
  assertSameOrigin(request);
  const session = await requireSession(request);
  await deletePlan(session.id, (await context.params).id);
  return json({ plans: await listPlans(session.id) });
});
