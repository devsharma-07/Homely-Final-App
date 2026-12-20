import { motion } from "motion/react";
import type { ReactNode } from "react";
import { dayStatus, mealDescription, mealsOn, nutritionGoals, recipeFor, servingsEaten, totalsFor, type NutritionGoals, type NutritionTotals } from "../nutrition";
import type { CookEntry, Settings } from "../types";
import { Icon } from "./Icon";
import { NutritionCalendar } from "./NutritionCalendar";
import { ProgressRing } from "./ProgressRing";
import { RecipeThumb } from "./RecipeThumb";

interface NutritionScreenProps {
  cookLog: CookEntry[];
  settings: Settings;
  today: Date;
  onLogMeal: () => void;
  onEditMeal: (id: string) => void;
  onBrowseRecipes: () => void;
  onSelectDay: (day: Date) => void;
  /** The weekly meal plan, shown under today's meals. */
  mealPlan?: ReactNode;
}

const MACROS = [
  { key: "protein", label: "Protein" },
  { key: "carbs", label: "Carbs" },
  { key: "fat", label: "Fat" },
] as const;

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** Calories (biggest), protein/carbs/fat rings, and fiber and sugar bars for one day. */
export function NutritionBreakdown({ totals, goals }: { totals: NutritionTotals; goals: NutritionGoals }) {
  const status = dayStatus(totals.calories, goals.calories);
  const left = goals.calories - totals.calories;
  const tone = status === "none" ? "neutral" : status;
  return (
    <div className="nutrition-breakdown">
      <div className="calorie-hero">
        <ProgressRing progress={totals.calories / goals.calories} size={148} stroke={13} tone={tone} label={`${totals.calories} of ${goals.calories} calories`}>
          <span className="calorie-number">{totals.calories.toLocaleString()}</span>
          <span className="calorie-unit">kcal eaten</span>
        </ProgressRing>
        <div className="calorie-summary">
          <div className="calorie-goal">of {goals.calories.toLocaleString()} kcal goal</div>
          <div className={`calorie-left calorie-${tone}`}>
            {left >= 0 ? `${left.toLocaleString()} kcal left` : `${(-left).toLocaleString()} kcal over`}
          </div>
          {status === "met" && <div className="goal-badge">✓ Goal met</div>}
        </div>
      </div>

      <div className="macro-row">
        {MACROS.map(({ key, label }) => (
          <div key={key} className="macro">
            <ProgressRing progress={totals[key] / goals[key]} size={74} stroke={8} tone={totals[key] >= goals[key] ? "met" : "neutral"}>
              <span className="macro-percent">{Math.round((totals[key] / goals[key]) * 100)}%</span>
            </ProgressRing>
            <div className="macro-label">{label}</div>
            <div className="macro-amount">
              {totals[key]} / {goals[key]} g
            </div>
          </div>
        ))}
      </div>

      <div className="nutrient-bars">
        <div className="nutrient-bar">
          <div className="nutrient-bar-head">
            <span>Fiber</span>
            <span>
              {totals.fiber} / {goals.fiber} g
            </span>
          </div>
          <div className="nutrient-track">
            <motion.div className="nutrient-fill" initial={{ width: 0 }} animate={{ width: `${Math.min(totals.fiber / goals.fiber, 1) * 100}%` }} />
          </div>
        </div>
        <div className="nutrient-bar">
          <div className="nutrient-bar-head">
            <span>Sugar</span>
            <span>
              {totals.sugar} g · limit {goals.sugar} g
            </span>
          </div>
          <div className="nutrient-track">
            <motion.div
              className={`nutrient-fill ${totals.sugar > goals.sugar ? "nutrient-fill-over" : ""}`}
              initial={{ width: 0 }}
              animate={{ width: `${Math.min(totals.sugar / goals.sugar, 1) * 100}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/** The meals logged for one day, each tappable to change servings or remove it. */
export function MealList({ meals, onEditMeal }: { meals: CookEntry[]; onEditMeal: (id: string) => void }) {
  return (
    <ul className="meal-list">
      {meals.map((entry) => {
        const recipe = recipeFor(entry);
        if (!recipe || !entry.id) return null;
        const id = entry.id;
        const calories = Math.round(recipe.calories * servingsEaten(entry));
        return (
          <li key={id}>
            <button className="meal-row" onClick={() => onEditMeal(id)} aria-label={`${recipe.name}, ${mealDescription(entry)}. Edit`}>
              <RecipeThumb recipe={recipe} />
              <span className="meal-text">
                <span className="meal-name">{recipe.name}</span>
                <span className="meal-meta">
                  {formatTime(entry.cookedAt)} · {mealDescription(entry)}
                </span>
              </span>
              <span className={`meal-calories ${calories === 0 ? "meal-calories-none" : ""}`}>{calories > 0 ? `${calories} kcal` : "0 kcal"}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function NutritionScreen({ cookLog, settings, today, onLogMeal, onEditMeal, onBrowseRecipes, onSelectDay, mealPlan }: NutritionScreenProps) {
  const goals = nutritionGoals(settings);
  const meals = mealsOn(cookLog, today);
  const totals = totalsFor(meals);
  const dateLabel = today.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="stack">
      <section className="panel" aria-labelledby="today-nutrition-title">
        <div className="panel-head">
          <div className="panel-title">
            <Icon name="chart" />
            <h2 id="today-nutrition-title">Today's nutrition</h2>
          </div>
          <span className="pill">{dateLabel}</span>
        </div>
        <NutritionBreakdown totals={totals} goals={goals} />
        <p className="nutrition-note">
          Numbers are estimates from each recipe. Goals come from your {goals.calories.toLocaleString()} kcal target and your{" "}
          {settings.goals.map((goal) => `"${goal}"`).join(" and ")} goal{settings.goals.length === 1 ? "" : "s"}, set in Preferences.
        </p>
      </section>

      <section className="panel" aria-labelledby="meals-today-title">
        <div className="panel-head">
          <div className="panel-title">
            <Icon name="leaf" />
            <h2 id="meals-today-title">Meals today</h2>
          </div>
          <button className="btn btn-primary btn-small" onClick={onLogMeal}>
            <Icon name="plus" size={15} /> Log a meal
          </button>
        </div>
        {meals.length === 0 ? (
          <div className="empty-state">
            <Icon name="leaf" size={28} />
            <p>Nothing logged yet today. Cook a recipe and tell Homely how much you ate, or log a meal you had.</p>
            <button className="btn" onClick={onBrowseRecipes}>
              Find a recipe
            </button>
          </div>
        ) : (
          <>
            <MealList meals={meals} onEditMeal={onEditMeal} />
            <p className="nutrition-note">Tap a meal to change how much you ate or remove it.</p>
          </>
        )}
      </section>

      {mealPlan}

      <NutritionCalendar cookLog={cookLog} calorieGoal={goals.calories} today={today} onSelectDay={onSelectDay} />
    </div>
  );
}
