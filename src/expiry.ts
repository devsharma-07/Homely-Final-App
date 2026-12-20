const DAY_MS = 86_400_000;

/** Formats a date as a local YYYY-MM-DD string (toISOString would shift it to UTC). */
export function toDateString(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(today: Date, days: number): string {
  const result = startOfDay(today);
  result.setDate(result.getDate() + days);
  return toDateString(result);
}

/** Whole days from today until the given YYYY-MM-DD date; negative once it has passed. */
export function daysUntil(dateString: string, today: Date = new Date()): number {
  const [year, month, day] = dateString.split("-").map(Number);
  const target = new Date(year, month - 1, day);
  return Math.round((target.getTime() - startOfDay(today).getTime()) / DAY_MS);
}

export type ExpiryLevel = "expired" | "soon" | "ok";

export interface ExpiryStatus {
  level: ExpiryLevel;
  label: string;
}

export const SOON_THRESHOLD_DAYS = 3;

export function expiryStatus(days: number): ExpiryStatus {
  if (days < 0) return { level: "expired", label: days === -1 ? "Expired yesterday" : `Expired ${-days} days ago` };
  if (days === 0) return { level: "expired", label: "Expires today" };
  if (days === 1) return { level: "soon", label: "1 day left" };
  if (days <= SOON_THRESHOLD_DAYS) return { level: "soon", label: `${days} days left` };
  if (days < 60) return { level: "ok", label: `${days} days left` };
  return { level: "ok", label: `${Math.round(days / 30)} months left` };
}
