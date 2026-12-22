// The payment to suggest: as much of the bill as cash safely allows, split so every due is met.
import { equalUsage } from "./allocation";
import { clamp, min, sum } from "./money";
import { capacities, minimumsUnknown, requiredPath, slotsFor } from "./paths";
import { smallestRepair } from "./repair";
import type { CashEvent, Draft, Profile } from "./types";

export interface Suggestion {
  draft: Draft;
  /** True only when this payment and the minimums keep the reserve and every due date. */
  safe: boolean;
}

/** Billed amounts first, with utilisation evened out when limits are known. */
export function splitAmount(profile: Profile, amount: bigint): Record<string, bigint> {
  const slots = slotsFor(profile, [], {});
  if (slots) return equalUsage(slots.map((s) => ({ ...s, cap: s.statement })), amount);
  let left = amount;
  return Object.fromEntries(
    profile.cards.map((c) => {
      const pay = clamp(left, 0n, c.statementDue ?? c.current);
      left -= pay;
      return [c.id, pay];
    }),
  );
}

/** The suggestion keeps the day the person chose to pay; the replay below checks it on that day. */
const draftOf = (profile: Profile, byCard: Record<string, bigint>): Draft => ({
  initiateOn: profile.draft.initiateOn > profile.asOf ? profile.draft.initiateOn : profile.asOf,
  total: sum(Object.values(byCard)),
  byCard,
});

function isSafe(profile: Profile, events: CashEvent[], draft: Draft): boolean {
  const path = requiredPath(profile, events, draft);
  return (
    !minimumsUnknown(profile) && path.trimmed === 0n && path.cash.reserveGap === 0n &&
    path.minimums.every((m) => m.status !== "late" && m.status !== "unfunded")
  );
}

export function suggestPayment(profile: Profile, events: CashEvent[]): Suggestion {
  const billed = sum(profile.cards.map((c) => c.statementDue ?? c.current));
  let draft = draftOf(profile, splitAmount(profile, min(capacities(profile, events).early, billed)));
  // Move money towards the card that needs it, or lower the total, until the replay passes.
  for (let attempt = 0; attempt < 3; attempt++) {
    if (isSafe(profile, events, draft)) return { draft, safe: true };
    const repair = smallestRepair({ ...profile, draft }, events);
    if (!repair.proposed || repair.proposed.total > draft.total) break;
    draft = repair.proposed;
  }
  const nothing = draftOf(profile, Object.fromEntries(profile.cards.map((c) => [c.id, 0n])));
  return { draft: nothing, safe: isSafe(profile, events, nothing) };
}
