// Small, pure edits to a wire profile. Every screen builds its trial scenario through these.
import type { Slot, Split } from "./allocation";
import { slotsFor } from "./paths";
import { parseProfile, type WireProfile } from "./schema";
import { splitAmount } from "./suggest";
import { equalUsage } from "./allocation";

/** Pays the card with the highest utilisation first, then the next. */
export function concentrateSplit(slots: Slot[], total: bigint): { split: Split; order: Slot[] } {
  const order = [...slots].sort((a, b) => Number(b.balance * a.limit - a.balance * b.limit) || a.cardId.localeCompare(b.cardId));
  let left = total;
  const split: Split = Object.fromEntries(
    order.map((s) => {
      const pay = left < s.balance ? left : s.balance;
      left -= pay;
      return [s.cardId, pay];
    }),
  );
  return { split, order };
}

export type WireSplit = Record<string, string>;
const wire = (split: Split): WireSplit => Object.fromEntries(Object.entries(split).map(([k, v]) => [k, v.toString()]));

export function withSplit(profile: WireProfile, byCard: WireSplit): WireProfile {
  const total = Object.values(byCard).reduce((a, v) => a + BigInt(v), 0n).toString();
  return { ...profile, draft: { ...profile.draft, total, byCard } };
}

export function withStress(profile: WireProfile, delayDays: number, emergency?: { amount: string; on: string }): WireProfile {
  return {
    ...profile,
    stress: { ...profile.stress, delayDays, emergency: emergency ?? { ...profile.stress.emergency, amount: "0" } },
  };
}

/** The two standard ways to split one budget. Null when a limit is missing or the profile is invalid. */
export function standardSplits(profile: WireProfile, total: string) {
  try {
    const parsed = parseProfile(withSplit(profile, Object.fromEntries(profile.cards.map((c) => [c.id, "0"]))));
    const slots = slotsFor(parsed, [], {});
    if (!slots) return null;
    const { split, order } = concentrateSplit(slots, BigInt(total));
    return { concentrate: wire(split), balance: wire(equalUsage(slots, BigInt(total))), firstCardId: order[0].cardId };
  } catch {
    return null;
  }
}

/** A new budget, split the way the suggestion splits it. */
export function splitBudget(profile: WireProfile, total: string): WireSplit | null {
  try {
    const parsed = parseProfile(withSplit(profile, Object.fromEntries(profile.cards.map((c) => [c.id, "0"]))));
    return wire(splitAmount(parsed, BigInt(total)));
  } catch {
    return null;
  }
}

export const sameSplit = (a: WireSplit, b: WireSplit, ids: string[]) => ids.every((id) => BigInt(a[id] ?? "0") === BigInt(b[id] ?? "0"));
