// The fictional demo scenario and its manual score entries. Demo mode and tests only.
import { sampleProfile } from "./sample";
import type { WireProfile } from "./schema";

/** The sample household with its suggested opening split: ₹12,500 to Card A and ₹2,500 to Card B. */
export function demoProfile(): WireProfile {
  return { ...sampleProfile(), draft: { initiateOn: "2026-12-22", total: "1500000", byCard: { A: "1250000", B: "250000" } } };
}

export const DEMO_AS_OF = "2026-12-22";

export const DEMO_SCORES = [
  { reportDate: "2026-09-22", score: 709 },
  { reportDate: "2026-10-22", score: 714 },
  { reportDate: "2026-11-22", score: 712 },
  { reportDate: "2026-12-22", score: 718 },
] as const;
