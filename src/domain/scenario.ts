// Small, pure edits to a wire profile. Every screen builds its trial scenario through these.
import { equalUsage, type Slot, type Split } from "./allocation";
import { slotsFor } from "./paths";
import { parseProfile, type WireProfile } from "./schema";
import { splitAmount } from "./suggest";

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

/** Sets the salary delay, and the extra expense only when one is given. A shock not named here is kept. */
export function withStress(profile: WireProfile, delayDays: number, emergency?: { amount: string; on: string }): WireProfile {
  return {
    ...profile,
    stress: { ...profile.stress, delayDays, emergency: emergency ?? profile.stress.emergency },
  };
}

export const withoutExpense = (profile: WireProfile): WireProfile =>
  withStress(profile, profile.stress.delayDays, { ...profile.stress.emergency, amount: "0" });

/** The same plan with salary on time and no extra expense. */
export const withoutShocks = (profile: WireProfile): WireProfile => withStress(withoutExpense(profile), 0);

/** The values the stress screens test: whatever is active, otherwise what was last being tried. */
export function testControls(profile: WireProfile, current: { testDelay: number; testExpense: { amount: string; on: string } }) {
  const { delayDays, emergency } = profile.stress;
  return {
    testDelay: delayDays > 0 ? delayDays : current.testDelay,
    testExpense: emergency.amount !== "0" ? { amount: emergency.amount, on: emergency.on } : current.testExpense,
  };
}

/** Re-applies active shocks to a plan rebuilt from the person's details, which do not ask about them. */
export function carryShocks(rebuilt: WireProfile, previous: WireProfile): WireProfile {
  const { delayDays, emergency } = previous.stress;
  return withStress(
    rebuilt,
    rebuilt.stress.salaryEventId ? delayDays : 0,
    emergency.amount !== "0" && emergency.on >= rebuilt.asOf ? emergency : rebuilt.stress.emergency,
  );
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
