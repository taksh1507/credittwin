import { handle, json } from "@/server/http";
import { getPlan } from "@/server/plans";
import { requireSession } from "@/server/session";

export const dynamic = "force-dynamic";

export const GET = handle(async (request: Request, context: { params: Promise<{ id: string }> }) => {
  const session = await requireSession(request);
  return json(await getPlan(session.id, (await context.params).id));
});
