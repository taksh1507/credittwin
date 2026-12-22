// Starting a new plan after payments were recorded: money already sent is not planned a second time.
import { actionProgress, effective, type StoredObservation } from "./evidence";
import { positive, sum } from "./money";
import type { Payment, Profile } from "./types";

export function remainingProfile(profile: Profile, actions: Payment[], observations: StoredObservation[]) {
  const live = effective(observations);
  const progress = actionProgress(actions, live);
  const sent = (cardId: string) => sum(progress.filter((a) => a.cardId === cardId).map((a) => a.initiated));
  const total = sum(progress.map((a) => a.initiated));
  const dates = live.flatMap((o) => (o.data.type === "initiation" ? [o.data.on] : [])).sort();
  const cards = profile.cards.map((c) => {
    const paid = sent(c.id);
    const less = (v: bigint | null) => (v === null ? null : positive(v - paid));
    return { ...c, current: positive(c.current - paid), statementDue: less(c.statementDue), minimumDue: less(c.minimumDue), overdue: positive(c.overdue - paid) };
  });
  const next: Profile = {
    ...profile,
    openingCash: positive(profile.openingCash - total),
    cards,
    draft: { initiateOn: profile.asOf, total: 0n, byCard: Object.fromEntries(cards.map((c) => [c.id, 0n])) },
  };
  return {
    profile: next,
    sent: total,
    /** A payment dated after the plan started means other events may have happened too. */
    needsFreshBalances: dates.some((d) => d > profile.asOf),
  };
}
