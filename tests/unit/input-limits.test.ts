import { describe, expect, it } from "vitest";
import { z } from "zod";
import { profileSchema, type WireProfile } from "@/domain/schema";
import { sampleProfile } from "@/domain/sample";
import { readBody } from "@/server/http";

describe("dates are bounded", () => {
  it.each<[string, (p: WireProfile) => void]>([
    ["review date", (p) => (p.reviewOn = "4000-01-01")],
    ["income date", (p) => (p.events[2].on = "2030-01-01")],
    ["due date", (p) => (p.cards[0].dueOn = "2099-01-01")],
    ["target date", (p) => (p.target!.postedBy = "2029-01-01")],
    ["current date", (p) => (p.asOf = "9999-01-01")],
  ])("rejects a far-future %s", (_name, edit) => {
    const p = sampleProfile();
    edit(p);
    expect(profileSchema.safeParse(p).success).toBe(false);
  });
});

describe("request bodies", () => {
  it("stops an oversized body that declares no length", async () => {
    let sent = 0;
    const body = new ReadableStream({
      pull(controller) {
        if (++sent > 1000) controller.close();
        else controller.enqueue(new Uint8Array(16 * 1024));
      },
    });
    const request = new Request("http://localhost/api", { method: "POST", headers: { "content-type": "application/json" }, body, duplex: "half" } as RequestInit);
    await expect(readBody(request, z.object({}))).rejects.toMatchObject({ status: 413 });
    expect(sent).toBeLessThan(10);
  });
});
