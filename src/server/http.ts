// Shared request handling: same-origin checks, size limits, safe errors and private responses.
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { fieldErrors } from "@/domain/schema";

const MAX_BODY = 64 * 1024;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "private, no-store", ...headers },
  });
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host") ?? new URL(request.url).host;
  if (request.headers.get("sec-fetch-site") === "cross-site")
    throw new ApiError(403, "forbidden_origin", "Cross-site requests are not allowed.");
  if (origin) {
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = null;
    }
    if (originHost !== host) throw new ApiError(403, "forbidden_origin", "Cross-site requests are not allowed.");
  }
}

const tooLarge = () => new ApiError(413, "too_large", "That request is too large.");

/** Stops reading at the limit, so a body sent without a length cannot fill memory. */
async function readText(request: Request): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    size += part.value.byteLength;
    if (size > MAX_BODY) {
      await reader!.cancel();
      throw tooLarge();
    }
    chunks.push(part.value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function readBody<S extends z.ZodType>(request: Request, schema: S): Promise<z.output<S>> {
  assertSameOrigin(request);
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw new ApiError(415, "unsupported_type", "Send the request as JSON.");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) throw tooLarge();
  const text = await readText(request);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ApiError(400, "invalid_json", "The request was not valid JSON.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success)
    throw new ApiError(422, "validation_failed", "Check the highlighted fields.", fieldErrors(parsed.error));
  return parsed.data;
}

/** Stable hash of a request, independent of key order, used to detect reused idempotency keys. */
export function hashRequest(value: unknown): string {
  const canonical = (v: unknown): unknown =>
    typeof v === "bigint"
      ? v.toString()
      : Array.isArray(v)
        ? v.map(canonical)
        : v && typeof v === "object"
          ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canonical(x)]))
          : v;
  return createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
}

export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (error) {
      if (error instanceof ApiError)
        return json({ error: { code: error.code, message: error.message, fields: error.fields } }, error.status);
      // Log only an ID and the error class: never request bodies, tokens or account details.
      const id = randomUUID();
      console.error(`[api] ${id} ${error instanceof Error ? error.name : "UnknownError"}`);
      return json({ error: { code: "server_error", message: `Something went wrong on the server. Retry, or quote reference ${id.slice(0, 8)}.` } }, 500);
    }
  };
}
