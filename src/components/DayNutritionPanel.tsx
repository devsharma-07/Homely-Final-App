import { sameDay } from "../calendar";
import { dayStatus, GOAL_TOLERANCE, type NutritionGoals, type NutritionTotals } from "../nutrition";
import type { CookEntry } from "../types";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { MealList, NutritionBreakdown } from "./NutritionScreen";

interface DayNutritionPanelProps {
  day: Date;
  today: Date;
  meals: CookEntry[];
  totals: NutritionTotals;
  goals: NutritionGoals;
  onEditMeal: (id: string) => void;
  onClose: () => void;
}

/** The headline for a day: met, under, over, or nothing logged. */
function statusMessage(totals: NutritionTotals, goals: NutritionGoals): { tone: string; text: string } {
  const status = dayStatus(totals.calories, goals.calories);
  const difference = Math.abs(goals.calories - totals.calories).toLocaleString();
  switch (status) {
    case "met":
      return { tone: "met", text: "Calorie goal met" };
    case "under":
      return { tone: "under", text: `${difference} kcal under your goal` };
    case "over":
      return { tone: "over", text: `${difference} kcal over your goal` };
    default:
      return { tone: "none", text: "Nothing logged this day" };
  }
}

/** Which daily goals were hit, beyond calories. */
function goalChecks(totals: NutritionTotals, goals: NutritionGoals): { label: string; met: boolean; detail: string }[] {
  const percent = Math.round(GOAL_TOLERANCE * 100);
  return [
    {
      label: "Calories",
      met: dayStatus(totals.calories, goals.calories) === "met",
      detail: `within ${percent}% of ${goals.calories.toLocaleString()} kcal`,
    },
    { label: "Protein", met: totals.protein >= goals.protein, detail: `at least ${goals.protein} g` },
    { label: "Fiber", met: totals.fiber >= goals.fiber, detail: `at least ${goals.fiber} g` },
    { label: "Sugar", met: totals.sugar <= goals.sugar, detail: `under ${goals.sugar} g` },
  ];
}

/** Opens from a calendar day: a side panel on laptops, a bottom sheet on phones. */
export function DayNutritionPanel({ day, today, meals, totals, goals, onEditMeal, onClose }: DayNutritionPanelProps) {
  const isToday = sameDay(day, today);
  const title = `${isToday ? "Today, " : ""}${day.toLocaleDateString(undefined, { weekday: isToday ? undefined : "long", month: "long", day: "numeric" })}`;
  const status = statusMessage(totals, goals);
  const logged = totals.calories > 0 || meals.length > 0;

  return (
    <Dialog title={title} onClose={onClose} placement="side" className="day-panel">
      <div className={`day-status day-status-${status.tone}`} role="status">
        <Icon name={status.tone === "met" ? "check" : status.tone === "none" ? "calendar" : "info"} size={18} />
        {status.text}
      </div>

      {logged ? (
        <>
          <ul className="goal-checks" aria-label="Daily goals">
            {goalChecks(totals, goals).map((check) => (
              <li key={check.label} className={check.met ? "goal-check-met" : ""}>
                <span className="goal-check-mark" aria-hidden="true">
                  {check.met ? "✓" : "–"}
                </span>
                <span>
                  <strong>{check.label}</strong> {check.detail}
                </span>
                <span className="visually-hidden">{check.met ? "met" : "not met"}</span>
              </li>
            ))}
          </ul>
          <NutritionBreakdown totals={totals} goals={goals} />
          <h3 className="day-panel-subtitle">Meals</h3>
          {meals.length > 0 ? <MealList meals={meals} onEditMeal={onEditMeal} /> : <p className="side-empty">No meals logged.</p>}
        </>
      ) : (
        <p className="day-panel-empty">
          {isToday ? "Cook a recipe or log a meal and it will show up here." : "No meals were logged on this day, so there's nothing to compare against your goals."}
        </p>
      )}
    </Dialog>
  );
}
