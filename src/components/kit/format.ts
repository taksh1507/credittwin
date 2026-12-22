import { formatDate } from "@/domain/date";
import { formatINR, formatPercent } from "@/domain/money";

export const rupees = (v: string | bigint | null | undefined) => (v === null || v === undefined ? "Unknown" : formatINR(v));

type UsageLike = { status: string; balance: string | null; limit: string | null };
export const usageText = (u: UsageLike) =>
  u.status === "ok" && u.balance !== null && u.limit !== null ? formatPercent(u.balance, u.limit) : "Unknown";
/** 0–100 for bar widths. Over-limit values are clamped for drawing only. */
export const usageShare = (u: UsageLike) =>
  u.status === "ok" && u.balance !== null && u.limit !== null && BigInt(u.limit) > 0n
    ? Math.min(100, Number((BigInt(u.balance) * 10000n) / BigInt(u.limit)) / 100)
    : 0;

export const day = (iso: string) => formatDate(iso);
export const fullDay = (iso: string) => formatDate(iso, true);
export const cardLabel = (card: { id: string; name?: string }) => card.name ?? `Card ${card.id}`;
export const labelOf = (cards: { id: string; name?: string }[], id: string) => cardLabel(cards.find((c) => c.id === id) ?? { id });
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const EVENT_NAMES: Record<string, string> = {
  essential: "Rent & bills",
  emi: "Loan EMI",
  salary: "Salary",
  other_income: "Other income",
  other_expense: "Other expense",
  emergency: "Extra expense",
};
