import { handle, json, readBody } from "@/server/http";
import { addObservation, observationRequestSchema } from "@/server/plans";
import { requireSession } from "@/server/session";

export const dynamic = "force-dynamic";

export const POST = handle(async (request: Request, context: { params: Promise<{ id: string }> }) => {
  const session = await requireSession(request);
  const body = await readBody(request, observationRequestSchema);
  const { created, plan } = await addObservation(session.id, (await context.params).id, body);
  return json(plan, created ? 201 : 200);
});
