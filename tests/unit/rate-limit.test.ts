import { describe, expect, it } from "vitest";
import { rateLimit } from "@/server/rate-limit";

describe("CT-20 request limits", () => {
  it("rejects the request after the limit and allows it again in the next window", () => {
    for (let i = 0; i < 3; i++) rateLimit("k", 3, 1000);
    expect(() => rateLimit("k", 3, 2000)).toThrow(/Too many requests/);
    expect(() => rateLimit("other", 3, 2000)).not.toThrow();
    expect(() => rateLimit("k", 3, 61_001)).not.toThrow();
  });
});
