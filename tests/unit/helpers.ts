import { applyStress } from "@/domain/ledger";
import { sampleProfile } from "@/domain/sample";
import { parseProfile, type WireProfile } from "@/domain/schema";
import { simulate } from "@/domain/simulate";

/** Rupees to paise, for readable expectations. */
export const rs = (rupees: number) => BigInt(Math.round(rupees * 100));
export const wire = (rupees: number) => rs(rupees).toString();

export function profileWith(edit?: (p: WireProfile) => void) {
  const p = sampleProfile();
  edit?.(p);
  return parseProfile(p);
}

export function draft(p: WireProfile, a: number, b: number, initiateOn = "2026-12-22") {
  p.draft = { initiateOn, total: (rs(a) + rs(b)).toString(), byCard: { A: wire(a), B: wire(b) } };
}

export const run = (edit?: (p: WireProfile) => void) => simulate(profileWith(edit));
export const eventsOf = (p: ReturnType<typeof profileWith>) => applyStress(p, p.stress);
export const balanceOn = (rows: { date: string; balance: bigint }[], date: string) =>
  rows.filter((r) => r.date <= date).at(-1)!.balance;
export const event = (p: WireProfile, id: string) => p.events.find((e) => e.id === id)!;
