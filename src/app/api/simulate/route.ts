import { z } from "zod";
import { profileSchema, toWire } from "@/domain/schema";
import { simulate } from "@/domain/simulate";
import type { Profile } from "@/domain/types";
import { handle, json, readBody } from "@/server/http";
import { requireSession } from "@/server/session";

export const dynamic = "force-dynamic";

/** Pure calculation: reads nothing but the session and writes nothing. */
export const POST = handle(async (request: Request) => {
  await requireSession(request);
  const { profile } = await readBody(request, z.object({ profile: profileSchema }));
  return json(toWire(simulate(profile as unknown as Profile)));
});
