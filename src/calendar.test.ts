import { describe, expect, it } from "vitest";
import { calendarTitle, monthGrid, sameDay, shiftAnchor, weekDays } from "./calendar";

const halloween = new Date(2026, 9, 31); // Saturday, October 31, 2026

describe("calendar math", () => {
  it("lays out a month with the 1st under the right weekday", () => {
    const grid = monthGrid(halloween);
    // October 1, 2026 is a Thursday: four blanks for Sunday to Wednesday.
    expect(grid.slice(0, 4)).toEqual([null, null, null, null]);
    expect(grid[4]?.getDate()).toBe(1);
    expect(grid.filter(Boolean)).toHaveLength(31);
  });

  it("gives the Sunday-to-Saturday week around a date, even across months", () => {
    const week = weekDays(new Date(2026, 10, 3)); // Tuesday, November 3
    expect(week.map((day) => `${day.getMonth() + 1}/${day.getDate()}`)).toEqual(["11/1", "11/2", "11/3", "11/4", "11/5", "11/6", "11/7"]);
    expect(weekDays(halloween)[0].getDate()).toBe(25);
  });

  it("moves by a week or a month", () => {
    expect(sameDay(shiftAnchor(halloween, "week", 1), new Date(2026, 10, 7))).toBe(true);
    expect(sameDay(shiftAnchor(halloween, "month", -1), new Date(2026, 8, 1))).toBe(true);
    expect(sameDay(shiftAnchor(new Date(2026, 11, 15), "month", 1), new Date(2027, 0, 1))).toBe(true);
  });

  it("titles a month and a week", () => {
    expect(calendarTitle(halloween, "month")).toMatch(/October 2026/);
    expect(calendarTitle(halloween, "week")).toMatch(/Oct 25 – 31, 2026/);
    expect(calendarTitle(new Date(2026, 10, 1), "week")).toMatch(/Nov 1 – 7, 2026/);
  });
});
