import type { Goal, Nutrition, Recipe } from "./data/catalog";
import { toDateString } from "./expiry";
import { findRecipe } from "./recipeLibrary";
import type { CookEntry, Settings } from "./types";

export interface NutritionTotals extends Nutrition {
  calories: number;
}

export interface NutritionGoals extends NutritionTotals {
  /** Sugar is a limit to stay under, not a target to reach. */
  sugarIsLimit: true;
}

/** Share of daily calories from [protein, carbs, fat] for each goal. */
const MACRO_SPLIT: Record<Goal, [number, number, number]> = {
  "Weight Loss": [0.3, 0.4, 0.3],
  "Muscle Gain": [0.3, 0.45, 0.25],
  "Increase Protein": [0.3, 0.4, 0.3],
  "Reduce Sugar": [0.25, 0.4, 0.35],
  "Eat Healthier": [0.2, 0.5, 0.3],
  "Maintain Weight": [0.2, 0.5, 0.3],
};

/** Daily targets from the calorie goal and the user's goals (protein/carbs 4 kcal/g, fat 9 kcal/g). With several goals, their splits are averaged. */
export function nutritionGoals(settings: Settings): NutritionGoals {
  const calories = settings.calorieGoal;
  const splits = settings.goals.map((goal) => MACRO_SPLIT[goal]);
  const average = (index: number) => splits.reduce((sum, split) => sum + split[index], 0) / splits.length;
  const [protein, carbs, fat] = [average(0), average(1), average(2)];
  return {
    calories,
    protein: Math.round((calories * protein) / 4),
    carbs: Math.round((calories * carbs) / 4),
    fat: Math.round((calories * fat) / 9),
    // About 14 g of fiber per 1,000 kcal is the usual guideline.
    fiber: Math.round((calories / 1000) * 14),
    sugar: settings.goals.includes("Reduce Sugar") ? 25 : 50,
    sugarIsLimit: true,
  };
}

/** A short label for the user's goals, like "Increase Protein" or "Increase Protein +2". */
export function goalsSummary(goals: Goal[]): string {
  return goals.length <= 1 ? (goals[0] ?? "") : `${goals[0]} +${goals.length - 1}`;
}

export function servingsEaten(entry: CookEntry): number {
  return entry.servingsEaten ?? 1;
}

export function wasCooked(entry: CookEntry): boolean {
  return entry.cooked !== false;
}

export function recipeFor(entry: CookEntry): Recipe | undefined {
  return findRecipe(entry.recipeId);
}

/** Meals logged on one calendar day, oldest first. */
export function mealsOn(cookLog: CookEntry[], day: Date): CookEntry[] {
  const date = toDateString(day);
  return cookLog
    .filter((entry) => toDateString(new Date(entry.cookedAt)) === date)
    .sort((a, b) => a.cookedAt.localeCompare(b.cookedAt));
}

const EMPTY_TOTALS: NutritionTotals = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0 };

/** What was eaten in these meals. Meals cooked only for others add nothing. */
export function totalsFor(meals: CookEntry[]): NutritionTotals {
  const totals = { ...EMPTY_TOTALS };
  for (const entry of meals) {
    const recipe = recipeFor(entry);
    if (!recipe) continue;
    const servings = servingsEaten(entry);
    totals.calories += recipe.calories * servings;
    for (const key of ["protein", "carbs", "fat", "fiber", "sugar"] as const) totals[key] += recipe.nutrition[key] * servings;
  }
  for (const key of Object.keys(totals) as (keyof NutritionTotals)[]) totals[key] = Math.round(totals[key]);
  return totals;
}

export type DayStatus = "none" | "under" | "met" | "over";

/** Within 10% of the calorie goal counts as met. Days with nothing eaten have no status. */
export const GOAL_TOLERANCE = 0.1;

export function dayStatus(calories: number, goal: number): DayStatus {
  if (calories <= 0) return "none";
  if (calories > goal * (1 + GOAL_TOLERANCE)) return "over";
  if (calories < goal * (1 - GOAL_TOLERANCE)) return "under";
  return "met";
}

/** The most servings someone can log for one meal (the store rejects more). */
export const MAX_SERVINGS = 20;

/** "½", "1", "1½", "2", and custom amounts like "0.75" or "2.3". */
export function formatServings(servings: number): string {
  if (!Number.isInteger(servings * 2)) return String(Math.round(servings * 100) / 100);
  const whole = Math.floor(servings);
  const half = servings - whole >= 0.5 ? "½" : "";
  if (whole === 0) return half || "0";
  return `${whole}${half}`;
}

/** A typed-in serving count, or an error to show. Allows decimals like "0.75" and "2.5". */
export function parseServings(text: string): { servings: number } | { error: string } {
  const trimmed = text.trim();
  if (trimmed === "") return { error: "Enter how many servings you ate." };
  const servings = Number(trimmed);
  if (!Number.isFinite(servings) || servings < 0) return { error: "Enter a number, like 0.75 or 3." };
  if (servings > MAX_SERVINGS) return { error: `That's more than ${MAX_SERVINGS} servings. Check the number.` };
  return { servings: Math.round(servings * 100) / 100 };
}

/** How a meal shows in the log: "Cooked · ate 1 serving", "Cooked for others", "Ate ½ serving". */
export function mealDescription(entry: CookEntry): string {
  const servings = servingsEaten(entry);
  const eaten = `ate ${formatServings(servings)} serving${servings > 1 ? "s" : ""}`;
  if (servings === 0) return wasCooked(entry) ? "Cooked for others" : "Logged, none eaten";
  return wasCooked(entry) ? `Cooked · ${eaten}` : eaten.charAt(0).toUpperCase() + eaten.slice(1);
}

export interface GoalMeal<T extends Recipe> {
  recipe: T;
  /** Why it helps, like "Covers 42 g of the 120 g protein left". */
  reason: string;
}

/** Below this many calories left, today's goal counts as reached and no meals are suggested. */
export const GOAL_REACHED_MARGIN = 150;

/** Which nutrient each goal cares most about, and whether more of it is better. */
const GOAL_NUTRIENT: Record<Goal, { key: keyof Nutrition; more: boolean } | null> = {
  "Increase Protein": { key: "protein", more: true },
  "Muscle Gain": { key: "protein", more: true },
  "Weight Loss": { key: "fiber", more: true },
  "Eat Healthier": { key: "fiber", more: true },
  "Reduce Sugar": { key: "sugar", more: false },
  "Maintain Weight": null,
};

/**
 * Meals that fit the calories left today, best first: close to a meal-sized share of what's left,
 * strong in the nutrients the user's goals are about, and mostly in the fridge. Skips meals already eaten today.
 */
export function mealsToReachGoal<T extends Recipe & { matchPercent: number }>(
  recipes: T[],
  totals: NutritionTotals,
  goals: NutritionGoals,
  userGoals: Goal[],
  eatenToday: ReadonlySet<string>,
  count = 3,
): GoalMeal<T>[] {
  const caloriesLeft = goals.calories - totals.calories;
  if (caloriesLeft < GOAL_REACHED_MARGIN) return [];
  // One meal shouldn't be the whole day: aim for a third of the goal, or what's left if that's less.
  const target = Math.min(caloriesLeft, goals.calories / 3);
  // Each nutrient the goals care about, once (Muscle Gain and Increase Protein are both about protein).
  const focuses = userGoals
    .map((goal) => GOAL_NUTRIENT[goal])
    .filter((focus) => focus !== null)
    .filter((focus, index, all) => all.findIndex((other) => other.key === focus.key) === index);
  const focus = focuses[0];

  const score = (recipe: T) => {
    const fit = 1 - Math.abs(recipe.calories - target) / target;
    const nutrient = focuses.reduce((sum, { key, more }) => {
      const share = recipe.nutrition[key] / Math.max(goals[key] - totals[key], 1);
      return sum + (more ? Math.min(share, 1) : -share);
    }, 0);
    return fit + (focuses.length > 0 ? nutrient / focuses.length : 0) + recipe.matchPercent / 200;
  };

  return recipes
    .filter((recipe) => recipe.calories <= caloriesLeft * 1.1 && !eatenToday.has(recipe.id))
    .map((recipe) => ({ recipe, score: score(recipe) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map(({ recipe }) => ({ recipe, reason: goalMealReason(recipe, totals, goals, focus?.key) }));
}

function goalMealReason(recipe: Recipe, totals: NutritionTotals, goals: NutritionGoals, focus: keyof Nutrition | undefined): string {
  const caloriesLeft = goals.calories - totals.calories;
  if (focus === "sugar") return `Only ${recipe.nutrition.sugar} g sugar, ${recipe.calories} of your ${caloriesLeft.toLocaleString()} kcal left`;
  if (focus) {
    const left = goals[focus] - totals[focus];
    if (left > 0) return `Covers ${Math.min(recipe.nutrition[focus], left)} g of the ${left} g ${focus} you have left`;
  }
  return `${recipe.calories} of your ${caloriesLeft.toLocaleString()} kcal left`;
}
