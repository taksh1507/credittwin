// Private demo sessions: an opaque cookie token; only its digest is stored.
import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { ApiError } from "./http";
import { LIMITS, rateLimit } from "./rate-limit";

export const COOKIE = "ct_session";
export const SESSION_DAYS = 7;

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export function readToken(request: Request): string | null {
  const header = request.headers.get("cookie") ?? "";
  const match = new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{20,100})`).exec(header);
  return match?.[1] ?? null;
}

export async function findSession(request: Request) {
  const token = readToken(request);
  if (!token) return null;
  const session = await db.session.findUnique({ where: { tokenDigest: digest(token) } });
  return session && session.expiresAt > new Date() ? session : null;
}

export async function requireSession(request: Request) {
  const session = await findSession(request);
  if (!session) throw new ApiError(401, "session_expired", "Your demo session has expired. Start a new one to continue.");
  rateLimit(`session:${session.id}`, LIMITS.session);
  return session;
}

function cookie(request: Request, value: string, maxAge: number) {
  const secure = new URL(request.url).protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

export async function createSession(request: Request) {
  rateLimit("new-sessions", LIMITS.newSessions);
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  // Expired sessions and everything they own are removed whenever a new one starts.
  await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  const session = await db.session.create({ data: { tokenDigest: digest(token), expiresAt } });
  return { session, setCookie: cookie(request, token, SESSION_DAYS * 86_400) };
}

export async function endSession(sessionId: string) {
  await db.session.deleteMany({ where: { id: sessionId } });
}
