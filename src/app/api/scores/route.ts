import { scoreSchema } from "@/domain/scores";
import { handle, json, readBody } from "@/server/http";
import { createScore, listScores } from "@/server/scores";
import { requireSession } from "@/server/session";

export const dynamic = "force-dynamic";

export const GET = handle(async (request: Request) => {
  const session = await requireSession(request);
  return json({ scores: await listScores(session.id) });
});

export const POST = handle(async (request: Request) => {
  const session = await requireSession(request);
  const body = await readBody(request, scoreSchema);
  const created = await createScore(session.id, body);
  return json({ scores: await listScores(session.id) }, created ? 201 : 200);
});
