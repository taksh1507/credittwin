import { z } from "zod";
import { blankProfile, sampleProfile } from "@/domain/sample";
import { db } from "@/server/db";
import { handle, json, readBody } from "@/server/http";
import { listPlans } from "@/server/plans";
import { LIMITS, rateLimit } from "@/server/rate-limit";
import { listScores, seedDemoScores } from "@/server/scores";
import { createSession, endSession, findSession, readToken } from "@/server/session";

export const dynamic = "force-dynamic";

const schema = z.object({
  action: z.enum(["resume", "reset_draft", "blank_draft", "clear_session", "load_demo", "reset_demo", "clear_personal"]),
});

/**
 * Create or resume a private session. Saved data is removed only by "clear_session" (everything),
 * "reset_demo" (the example's plans and scores) and "clear_personal" (the user's own).
 */
export const POST = handle(async (request: Request) => {
  const { action } = await readBody(request, schema);
  let session = await findSession(request);
  if (session) rateLimit(`session:${session.id}`, LIMITS.session);
  const expired = !session && readToken(request) !== null;
  if (action === "clear_session" && session) {
    await endSession(session.id);
    session = null;
  }
  const headers: Record<string, string> = {};
  if (!session) {
    const created = await createSession(request);
    session = created.session;
    headers["set-cookie"] = created.setCookie;
  }
  if (action === "reset_demo" || action === "clear_personal") {
    const where = { sessionId: session.id, dataSet: action === "reset_demo" ? "demo" : "personal" };
    // Revisions point at their parent, so plans of one data set go together in one statement.
    await db.$transaction([db.plan.deleteMany({ where }), db.scoreEntry.deleteMany({ where })]);
  }
  if (action === "load_demo" || action === "reset_demo") await seedDemoScores(session.id);
  return json(
    {
      expired,
      expiresAt: session.expiresAt.toISOString(),
      profile: action === "blank_draft" ? blankProfile() : sampleProfile(),
      plans: await listPlans(session.id),
      scores: await listScores(session.id),
    },
    200,
    headers,
  );
});
