// Turns engine results into short sentences. No figure is calculated here.
import { formatDate } from "@/domain/date";
import type { Result, WirePath } from "../api";
import { cardLabel, rupees, usageText } from "../ui";

export const missed = (path: WirePath) => path.minimums.filter((m) => m.status === "late" || m.status === "unfunded");
export const unknown = (path: WirePath) => path.minimums.some((m) => m.status === "unknown");
export const isSafe = (path: WirePath) => !unknown(path) && !missed(path).length && path.cash.reserveGap === "0";

export function nameOf(cards: { id: string; name?: string }[], id: string) {
  return cardLabel(cards.find((c) => c.id === id) ?? { id });
}

/** "₹12,500 to HDFC and ₹2,500 to SBI" */
export function paymentText(payments: { cardId: string; amount: string }[], cards: { id: string; name?: string }[]) {
  const totals = new Map<string, bigint>();
  for (const p of payments) totals.set(p.cardId, (totals.get(p.cardId) ?? 0n) + BigInt(p.amount));
  return [...totals].map(([id, amount]) => `${rupees(amount.toString())} to ${nameOf(cards, id)}`).join(" and ");
}

/** Payments after today's proposal, grouped by the day they are made. */
export function laterPayments(result: Result, today: string) {
  const later = result.cycle.payments.filter((p) => !(p.kind === "draft" && p.initiateOn === today));
  const days = [...new Set(later.map((p) => p.initiateOn))].sort();
  return days.map((on) => ({ on, day: formatDate(on), payments: later.filter((p) => p.initiateOn === on) }));
}

export function bankAnswer(path: WirePath, reserve: string) {
  const lowest = `Lowest point: ${rupees(path.cash.lowest)} on ${formatDate(path.cash.lowestOn)}`;
  if (path.cash.deficit !== "0") return { tone: "bad" as const, answer: "Yes, it goes below ₹0", note: `Short by ${rupees(path.cash.deficit)}. ${lowest}.` };
  if (path.cash.reserveGap !== "0") return { tone: "warn" as const, answer: "It dips into your safety money", note: `${rupees(path.cash.reserveGap)} of your ${rupees(reserve)} safety money gets used. ${lowest}.` };
  return { tone: "good" as const, answer: "No", note: `${lowest}.` };
}

export function cardAnswer(path: WirePath, cards: { id: string; name?: string }[]) {
  if (unknown(path)) return { tone: "warn" as const, answer: "Can't tell yet", note: "Add each card's minimum due and due date." };
  const late = missed(path);
  if (late.length) {
    const list = late.map((m) => `${nameOf(cards, m.cardId)} needs ${rupees(m.required)}${m.dueOn ? ` by ${formatDate(m.dueOn)}` : ""}`);
    return { tone: "bad" as const, answer: "Yes", note: `${list.join(". ")}.` };
  }
  return { tone: "good" as const, answer: "No", note: "Every minimum is paid on time." };
}

export const usageNow = (result: Result) => usageText(result.health.usage);
export const usageAfter = (path: WirePath) => usageText(path.final.usage);
