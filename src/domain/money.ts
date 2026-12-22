// Exact money arithmetic. Every amount is an integer number of paise held in a BigInt.
export const MAX_PAISE = 2n ** 63n - 1n; // signed 64-bit, the database column limit
export const MIN_PAISE = -(2n ** 63n);

/** Parse a rupee string ("1,499.99") into paise. Returns null for anything inexact or invalid. */
export function parseRupees(input: string): bigint | null {
  const text = input.replace(/[₹,\s]/g, "");
  const match = /^(\d{1,17})(?:\.(\d{0,2}))?$/.exec(text);
  if (!match) return null;
  const paise = BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0") || "0");
  return paise <= MAX_PAISE ? paise : null;
}

/** Indian digit grouping: last three digits, then pairs. */
function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${head},${digits.slice(-3)}`;
}

export function formatINR(value: bigint | string): string {
  const paise = BigInt(value);
  const abs = paise < 0n ? -paise : paise;
  const fraction = abs % 100n;
  const tail = fraction === 0n ? "" : `.${fraction.toString().padStart(2, "0")}`;
  return `${paise < 0n ? "−" : ""}₹${groupIndian((abs / 100n).toString())}${tail}`;
}

/** Plain rupee text for an input field, without symbols or grouping. */
export function toRupeeInput(value: bigint | string | null | undefined): string {
  if (value === null || value === undefined) return "";
  const paise = BigInt(value);
  const abs = paise < 0n ? -paise : paise;
  const fraction = abs % 100n;
  const tail = fraction === 0n ? "" : `.${fraction.toString().padStart(2, "0")}`;
  return `${paise < 0n ? "-" : ""}${abs / 100n}${tail}`;
}

/** Percentage of part over whole, rounded half-up to two decimals, using integers only. */
export function formatPercent(part: bigint | string, whole: bigint | string): string {
  const w = BigInt(whole);
  if (w <= 0n) return "—";
  const hundredths = (BigInt(part) * 20000n + w) / (2n * w);
  const units = hundredths / 100n;
  const rest = (hundredths % 100n).toString().padStart(2, "0").replace(/0+$/, "");
  return `${units}${rest ? `.${rest}` : ""}%`;
}

export const sum = (values: readonly bigint[]): bigint => values.reduce((a, b) => a + b, 0n);
export const min = (...values: bigint[]): bigint => values.reduce((a, b) => (b < a ? b : a));
export const max = (...values: bigint[]): bigint => values.reduce((a, b) => (b > a ? b : a));
export const clamp = (v: bigint, lo: bigint, hi: bigint): bigint => min(max(v, lo), hi);
export const positive = (v: bigint): bigint => (v > 0n ? v : 0n);
