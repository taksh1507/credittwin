// Ways to split a total across cards. Bisection over BigInt: about 100 steps, never a paise-by-paise loop.
import { clamp, max, sum } from "./money";

export interface Slot {
  cardId: string;
  balance: bigint;
  limit: bigint;
  statement: bigint;
  floor: bigint; // required minimum that this split must respect
  cap?: bigint; // most this split may pay the card, when below its balance
}

export type Split = Record<string, bigint>;

/** Bounds: never above the balance; floors apply only when the total can actually cover them. */
function bounds(slots: Slot[], total: bigint) {
  const floors = sum(slots.map((s) => clamp(s.floor, 0n, s.balance)));
  return slots.map((s) => ({ ...s, lo: floors <= total ? clamp(s.floor, 0n, s.balance) : 0n, hi: clamp(s.cap ?? s.balance, 0n, s.balance) }));
}

/** Largest pay(level) whose sum is <= total, for a pay function that rises with level. */
function fill(total: bigint, top: bigint, pay: (level: bigint) => bigint[]): bigint[] {
  let lo = 0n;
  let hi = top;
  while (lo < hi) {
    const mid = (lo + hi + 1n) / 2n;
    if (sum(pay(mid)) <= total) lo = mid;
    else hi = mid - 1n;
  }
  return pay(lo);
}

const toSplit = (slots: { cardId: string }[], amounts: bigint[]): Split =>
  Object.fromEntries(slots.map((s, i) => [s.cardId, amounts[i]]));

export const payable = (slots: Slot[]) => sum(slots.map((s) => s.balance));

export function equalAmounts(slots: Slot[], total: bigint): Split {
  const items = bounds(slots, total);
  const target = clamp(total, 0n, payable(slots));
  const amounts = fill(target, target, (level) => items.map((s) => clamp(level, s.lo, s.hi)));
  let left = target - sum(amounts);
  items.forEach((s, i) => {
    if (left > 0n && amounts[i] < s.hi) {
      amounts[i] += 1n;
      left -= 1n;
    }
  });
  return toSplit(items, amounts);
}

/** Bring the remaining balances to the same utilisation ratio, using exact integer comparisons. */
export function equalUsage(slots: Slot[], total: bigint): Split {
  const items = bounds(slots, total);
  const target = clamp(total, 0n, sum(items.map((s) => s.hi)));
  const SCALE = 10n ** 24n;
  const top = max(...items.map((s) => (s.balance * SCALE) / s.limit)) + 1n;
  // level is measured downwards from the highest ratio, so payments rise as level rises.
  const amounts = fill(target, top, (level) =>
    items.map((s) => clamp(s.balance - ((top - level) * s.limit + SCALE - 1n) / SCALE, s.lo, s.hi)),
  );
  let left = target - sum(amounts);
  while (left > 0n) {
    // Give the spare paise to the card whose remaining ratio is highest.
    let pick = -1;
    items.forEach((s, i) => {
      if (amounts[i] >= s.hi) return;
      if (pick < 0 || (s.balance - amounts[i]) * items[pick].limit > (items[pick].balance - amounts[pick]) * s.limit) pick = i;
    });
    if (pick < 0) break;
    amounts[pick] += 1n;
    left -= 1n;
  }
  return toSplit(items, amounts);
}

/** Pay the smallest bill off first, after covering every card's required minimum. */
export function clearSmallestBill(slots: Slot[], total: bigint): { split: Split; clearedCardId: string } {
  const items = bounds(slots, total);
  const order = [...items].sort((a, b) => (a.statement < b.statement ? -1 : a.statement > b.statement ? 1 : a.cardId.localeCompare(b.cardId)));
  const amounts = new Map(items.map((s) => [s.cardId, s.lo]));
  let left = clamp(total, 0n, payable(slots)) - sum(items.map((s) => s.lo));
  const top = (s: (typeof items)[number], cap: bigint) => {
    const add = clamp(cap - amounts.get(s.cardId)!, 0n, left);
    amounts.set(s.cardId, amounts.get(s.cardId)! + add);
    left -= add;
  };
  for (const s of order) top(s, clamp(s.statement, 0n, s.hi));
  for (const s of order) top(s, s.hi);
  return { split: Object.fromEntries(amounts), clearedCardId: order[0].cardId };
}
