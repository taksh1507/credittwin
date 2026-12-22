import { z } from "zod";
import { blankProfile, sampleProfile } from "@/domain/sample";
import { handle, json, readBody } from "@/server/http";
import { listPlans } from "@/server/plans";
import { LIMITS, rateLimit } from "@/server/rate-limit";
import { createSession, endSession, findSession, readToken } from "@/server/session";

export const dynamic = "force-dynamic";

const schema = z.object({ action: z.enum(["resume", "reset_draft", "blank_draft", "clear_session"]) });

/** Create or resume a private session. Saved plans are removed only by "clear_session". */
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
  return json(
    {
      expired,
      expiresAt: session.expiresAt.toISOString(),
      profile: action === "blank_draft" ? blankProfile() : sampleProfile(),
      plans: await listPlans(session.id),
    },
    200,
    headers,
  );
});
