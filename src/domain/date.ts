// India-local calendar dates as "YYYY-MM-DD". UTC arithmetic keeps them free of timezone drift.
const DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

const toTime = (date: string) => Date.parse(`${date}T00:00:00Z`);
const fromTime = (time: number) => new Date(time).toISOString().slice(0, 10);

export const addDays = (date: string, days: number) => fromTime(toTime(date) + days * DAY);
export const diffDays = (from: string, to: string) => Math.round((toTime(to) - toTime(from)) / DAY);
export const laterOf = (a: string, b: string) => (a > b ? a : b);

export function monthEnd(date: string): string {
  const [year, month] = date.split("-").map(Number);
  return fromTime(Date.UTC(year, month, 0));
}

export function formatDate(date: string, withYear = false): string {
  const [year, month, day] = date.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]}${withYear ? ` ${year}` : ""}`;
}
