// Fixed-window request limits held in memory. They apply per server process: a deployment with
// several instances needs a shared store or a limit at the proxy.
import { ApiError } from "./http";

export const LIMITS = {
  /** Requests one session may make in a minute. Typing in a field recalculates, so this is generous. */
  session: 600,
  /** New sessions the server will create in a minute, across all visitors. */
  newSessions: 120,
};

const WINDOW_MS = 60_000;
const windows = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, now = Date.now()) {
  if (windows.size > 10_000) for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
  const current = windows.get(key);
  if (!current || current.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }
  if (++current.count > limit)
    throw new ApiError(429, "rate_limited", `Too many requests. Try again in ${Math.ceil((current.resetAt - now) / 1000)} seconds.`);
}
