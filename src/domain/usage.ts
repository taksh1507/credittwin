// Utilisation: distinct balances over one verified limit per independent limit group.
import { cardName } from "./ledger";
import { sum } from "./money";
import type { Card } from "./types";

export interface Usage {
  status: "ok" | "blocked";
  balance: bigint | null;
  limit: bigint | null;
  /** Null where a card's own denominator is not verified (shared limit). */
  perCard: { cardId: string; balance: bigint; limit: bigint | null }[];
  messages: string[];
}

export function usageFor(cards: Card[], balances: Record<string, bigint>): Usage {
  const messages: string[] = [];
  const groups = new Map<string, Card[]>();
  for (const c of cards) groups.set(c.limitGroup, [...(groups.get(c.limitGroup) ?? []), c]);

  let blocked = false;
  const limits: bigint[] = [];
  for (const members of groups.values()) {
    const limit = members[0].limit;
    if (limit === null) {
      blocked = true;
      messages.push(`Add the credit limit for ${members.map(cardName).join(" and ")} to see utilisation.`);
    } else limits.push(limit);
    if (members.length > 1) {
      messages.push(`${members.map(cardName).join(" and ")} share one limit, counted once.`);
      if (members.some((m) => m.balanceIncludesShared)) {
        blocked = true;
        messages.push("The shared balance appears on more than one card. Enter each card's own spend to see utilisation.");
      }
    }
  }

  return {
    status: blocked ? "blocked" : "ok",
    balance: blocked ? null : sum(cards.map((c) => balances[c.id] ?? c.current)),
    limit: blocked ? null : sum(limits),
    perCard: cards.map((c) => ({
      cardId: c.id,
      balance: balances[c.id] ?? c.current,
      limit: (groups.get(c.limitGroup)?.length ?? 0) > 1 ? null : c.limit,
    })),
    messages,
  };
}
