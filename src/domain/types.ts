// Domain types. The engine is pure: no UI, database or network imports anywhere under src/domain.
export type CardId = string;

export type EventKind = "essential" | "emi" | "salary" | "other_income" | "other_expense" | "emergency";

export interface CashEvent {
  id: string;
  kind: EventKind;
  label?: string;
  on: string;
  amount: bigint;
}

export interface Card {
  id: CardId;
  name?: string;
  limitGroup: string;
  limit: bigint | null;
  current: bigint;
  statementDue: bigint | null;
  minimumDue: bigint | null;
  overdue: bigint;
  dueOn: string | null;
  lastReportedOn: string | null;
  reportedBalance: bigint | null;
  /** True when the issuer shows one combined balance on several cards of a shared limit. */
  balanceIncludesShared: boolean;
}

export interface Draft {
  initiateOn: string;
  total: bigint;
  byCard: Record<CardId, bigint>;
}

export interface Stress {
  salaryEventId: string | null;
  delayDays: number;
  emergency: { on: string; amount: bigint };
}

export interface Profile {
  displayName: string;
  asOf: string;
  reviewOn: string | null;
  currency: "INR";
  timeZone: "Asia/Kolkata";
  openingCash: bigint;
  reserve: bigint;
  postingLagDays: number;
  balanceBasis: "posted_by_reference_date" | "unknown";
  events: CashEvent[];
  cards: Card[];
  target: { usageBps: number; postedBy: string } | null;
  draft: Draft;
  stress: Stress;
  score: { value: number; bureau: string; observedOn: string } | null;
}

export type PaymentKind = "draft" | "minimum" | "top_up" | "overdue" | "settlement";

export interface Payment {
  id: string;
  cardId: CardId;
  amount: bigint;
  initiateOn: string;
  postOn: string;
  kind: PaymentKind;
  reason: string;
}

export interface LedgerRow {
  id: string;
  date: string;
  type: "opening" | "debit" | "income" | "payment";
  label: string;
  delta: bigint;
  balance: bigint;
  cardId: CardId | null;
  /** True when a card payment relies on income expected the same day. */
  conditional: boolean;
  belowReserve: boolean;
  negative: boolean;
}

export interface CardState {
  cardId: CardId;
  current: bigint;
  billed: bigint | null;
  minimum: bigint | null;
  unbilled: bigint | null;
  paid: bigint;
}
