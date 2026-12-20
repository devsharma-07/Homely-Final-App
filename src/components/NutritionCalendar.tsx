import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { calendarTitle, monthGrid, sameDay, shiftAnchor, startOfDay, weekDays, type CalendarView } from "../calendar";
import { toDateString } from "../expiry";
import { dayStatus, totalsFor, type DayStatus } from "../nutrition";
import type { CookEntry } from "../types";
import { Icon } from "./Icon";
import { ProgressRing } from "./ProgressRing";

interface NutritionCalendarProps {
  cookLog: CookEntry[];
  calorieGoal: number;
  today: Date;
  onSelectDay: (day: Date) => void;
}

const WEEKDAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

const STATUS_WORDS: Record<DayStatus, string> = {
  none: "nothing logged",
  under: "under goal",
  met: "goal met",
  over: "over goal",
};

/** Calories eaten per day (YYYY-MM-DD), from the meal log. */
function caloriesByDay(cookLog: CookEntry[]): Map<string, number> {
  const byDay = new Map<string, CookEntry[]>();
  for (const entry of cookLog) {
    const key = toDateString(new Date(entry.cookedAt));
    byDay.set(key, [...(byDay.get(key) ?? []), entry]);
  }
  return new Map([...byDay].map(([key, meals]) => [key, totalsFor(meals).calories]));
}

/** A month or week of days, each ringed by how much of the calorie goal was eaten (like the Homely wireframe). */
export function NutritionCalendar({ cookLog, calorieGoal, today, onSelectDay }: NutritionCalendarProps) {
  const [view, setView] = useState<CalendarView>("month");
  const [anchor, setAnchor] = useState(() => startOfDay(today));
  const [direction, setDirection] = useState<1 | -1>(1);
  const calories = useMemo(() => caloriesByDay(cookLog), [cookLog]);
  const days = view === "month" ? monthGrid(anchor) : weekDays(anchor);
  const todayStart = startOfDay(today);
  const showingToday = days.some((day) => day && sameDay(day, todayStart));

  function move(step: 1 | -1) {
    setDirection(step);
    setAnchor((current) => shiftAnchor(current, view, step));
  }

  function switchView(next: CalendarView) {
    setView(next);
    // Keep the calendar on today when switching, so the week shown is this week.
    setAnchor(startOfDay(today));
  }

  return (
    <section className="panel nutrition-calendar" aria-labelledby="calendar-title">
      <div className="panel-head calendar-head">
        <div className="panel-title">
          <Icon name="calendar" />
          <h2 id="calendar-title">Calendar</h2>
        </div>
        <div className="segmented" role="group" aria-label="Calendar view">
          {(["week", "month"] as const).map((option) => (
            <button key={option} className={`segment ${view === option ? "active" : ""}`} aria-pressed={view === option} onClick={() => switchView(option)}>
              {option === "week" ? "Week" : "Month"}
            </button>
          ))}
        </div>
      </div>

      <div className="calendar-nav">
        <button className="icon-button calendar-arrow" onClick={() => move(-1)} aria-label={view === "month" ? "Previous month" : "Previous week"}>
          <Icon name="chevron-left" size={20} />
        </button>
        <div className="calendar-title" aria-live="polite">
          {calendarTitle(anchor, view)}
        </div>
        <button className="icon-button calendar-arrow" onClick={() => move(1)} aria-label={view === "month" ? "Next month" : "Next week"}>
          <Icon name="chevron" size={20} />
        </button>
      </div>
      {!showingToday && (
        <button className="btn btn-ghost btn-small calendar-today-button" onClick={() => setAnchor(todayStart)}>
          Back to today
        </button>
      )}

      <div className={`calendar-grid calendar-${view}`}>
        {WEEKDAY_LETTERS.map((letter, index) => (
          <div key={index} className="calendar-weekday" aria-hidden="true">
            {letter}
          </div>
        ))}
        <AnimatePresence mode="popLayout" initial={false} custom={direction}>
          <motion.div
            key={`${view}-${toDateString(anchor)}`}
            className="calendar-days"
            initial={{ opacity: 0, x: direction * 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction * -24 }}
            transition={{ duration: 0.2 }}
          >
            {days.map((day, index) => {
              if (!day) return <div key={`blank-${index}`} className="calendar-day calendar-day-blank" aria-hidden="true" />;
              const eaten = calories.get(toDateString(day)) ?? 0;
              const status = dayStatus(eaten, calorieGoal);
              const isToday = sameDay(day, todayStart);
              const isFuture = day > todayStart;
              const label = `${day.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}: ${
                status === "none" ? "nothing logged" : `${eaten.toLocaleString()} kcal, ${STATUS_WORDS[status]}`
              }`;
              return (
                <button
                  key={toDateString(day)}
                  className={`calendar-day ${isToday ? "calendar-today" : ""}`}
                  onClick={() => onSelectDay(day)}
                  disabled={isFuture}
                  aria-label={label}
                  aria-current={isToday ? "date" : undefined}
                >
                  <ProgressRing
                    progress={status === "none" ? 0 : eaten / calorieGoal}
                    size={view === "week" ? 52 : 42}
                    stroke={view === "week" ? 5 : 4}
                    tone={status === "none" ? "neutral" : status}
                  >
                    <span className="calendar-date">{day.getDate()}</span>
                  </ProgressRing>
                  {view === "week" && <span className="calendar-kcal">{eaten > 0 ? `${eaten.toLocaleString()}` : "–"}</span>}
                </button>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="calendar-legend" aria-label="What the colors mean">
        <span>
          <i className="legend-dot legend-met" /> Goal met
        </span>
        <span>
          <i className="legend-dot legend-under" /> Under
        </span>
        <span>
          <i className="legend-dot legend-over" /> Over
        </span>
        <span className="legend-note">Rings fill with the share of your {calorieGoal.toLocaleString()} kcal goal you ate. Tap a day for details.</span>
      </div>
    </section>
  );
}
