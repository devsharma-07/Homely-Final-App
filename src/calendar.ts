// Date math for the nutrition calendar. Weeks start on Sunday, like the Homely wireframe.

export type CalendarView = "week" | "month";

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** The Sunday-to-Saturday week containing `date`. */
export function weekDays(date: Date): Date[] {
  const sunday = startOfDay(date);
  sunday.setDate(sunday.getDate() - sunday.getDay());
  return Array.from({ length: 7 }, (_, index) => new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + index));
}

/** Every day of `date`'s month, padded with nulls so the 1st lands under its weekday. */
export function monthGrid(date: Date): (Date | null)[] {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const days = Array.from({ length: daysInMonth }, (_, index) => new Date(date.getFullYear(), date.getMonth(), index + 1));
  return [...Array<null>(first.getDay()).fill(null), ...days];
}

/** Moves the calendar by one week or one month. */
export function shiftAnchor(anchor: Date, view: CalendarView, direction: 1 | -1): Date {
  if (view === "week") return new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + 7 * direction);
  return new Date(anchor.getFullYear(), anchor.getMonth() + direction, 1);
}

/** "October 2026" for a month, "Oct 25 – 31, 2026" for a week. */
export function calendarTitle(anchor: Date, view: CalendarView): string {
  if (view === "month") return anchor.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const days = weekDays(anchor);
  const first = days[0];
  const last = days[6];
  const firstLabel = first.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const lastLabel =
    first.getMonth() === last.getMonth()
      ? String(last.getDate())
      : last.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `${firstLabel} – ${lastLabel}, ${last.getFullYear()}`;
}
