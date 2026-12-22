import { scoreSchema } from "@/domain/scores";
import { assertSameOrigin, handle, json, readBody } from "@/server/http";
import { deleteScore, listScores, updateScore } from "@/server/scores";
import { requireSession } from "@/server/session";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const PUT = handle(async (request: Request, context: Context) => {
  const session = await requireSession(request);
  const body = await readBody(request, scoreSchema);
  await updateScore(session.id, (await context.params).id, body);
  return json({ scores: await listScores(session.id) });
});

export const DELETE = handle(async (request: Request, context: Context) => {
  assertSameOrigin(request);
  const session = await requireSession(request);
  await deleteScore(session.id, (await context.params).id);
  return json({ scores: await listScores(session.id) });
});
