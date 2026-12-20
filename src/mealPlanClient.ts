import type { AiPlannedMeal, MealPlanRequest } from "../api/meal-plan";
import type { Recipe } from "./data/catalog";
import { daysUntil } from "./expiry";
import { addMeal, emptySlots, generateLocally, mealsIn, planToKeep, suitedSlots, type GenerateMode } from "./mealPlan";
import { allRecipes, findRecipe } from "./recipeLibrary";
import { availableItems, scoreRecipes } from "./recommend";
import { mealPlansLeftToday, recordMealPlan } from "./scanLimit";
import { amountLeftText, stockKind } from "./stock";
import type { CookEntry, FridgeItem, PlannedMeal, Settings } from "./types";

// A whole week is a big question, so the AI gets longer than other features before Homely plans it alone.
const AI_PATIENCE_MS = 35_000;
// The server takes up to 60 recipes to choose from (MAX_PLAN_CANDIDATES in api/meal-plan.ts).
const MAX_PLAN_CANDIDATES = 60;

export interface PlanWeekInput {
  items: FridgeItem[];
  plan: PlannedMeal[];
  cookLog: CookEntry[];
  settings: Settings;
  days: string[];
  mode: GenerateMode;
  today: Date;
  library?: Recipe[];
}

export interface PlanWeekResult {
  plan: PlannedMeal[];
  /** How many meals were added. */
  added: number;
  /** Set when Homely planned some or all of it without the AI, saying why. */
  note: string | null;
}

function fridgeAmount(item: FridgeItem): string {
  if (stockKind(item) === "count") return `${item.quantity} ${item.unit || "count"}`.trim();
  return amountLeftText(item) ?? `${item.quantity} ${item.unit}`.trim();
}

/** What the server needs: the empty meals, the fridge, and the best-matching recipes for the person's diet. */
export function buildPlanRequest(input: PlanWeekInput, kept: PlannedMeal[]): MealPlanRequest {
  const { items, settings, days, today } = input;
  const candidates = scoreRecipes(items, settings, today, input.library ?? allRecipes()).slice(0, MAX_PLAN_CANDIDATES);
  return {
    slots: emptySlots(kept, days, today),
    planned: kept
      .filter((meal) => days.includes(meal.date))
      .map((meal) => `${meal.date} ${meal.slot}: ${findRecipe(meal.recipeId)?.name ?? "a recipe"}`)
      .slice(0, 40),
    fridge: availableItems(items)
      .sort((a, b) => a.expiry.localeCompare(b.expiry))
      .slice(0, 80)
      .map((item) => ({ name: item.name.slice(0, 80), amount: fridgeAmount(item).slice(0, 40), daysLeft: daysUntil(item.expiry, today) })),
    candidates: candidates.map((recipe) => ({
      id: recipe.id,
      name: recipe.name.slice(0, 100),
      suits: suitedSlots(recipe),
      ingredients: recipe.ingredients.slice(0, 30).map((ingredient) => ingredient.slice(0, 60)),
      calories: recipe.calories,
    })),
    diet: settings.diet,
    goals: settings.goals.join(", "),
    calorieGoal: settings.calorieGoal,
    favoriteFoods: settings.favoriteFoods.slice(0, 30),
  };
}

async function fetchAiMeals(request: MealPlanRequest): Promise<AiPlannedMeal[]> {
  const response = await fetch("/api/meal-plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(AI_PATIENCE_MS),
  });
  const body = (await response.json().catch(() => ({}))) as { meals?: AiPlannedMeal[]; error?: string };
  if (!response.ok || !Array.isArray(body.meals)) throw new Error(body.error ?? "Homely's AI couldn't plan your week.");
  return body.meals;
}

/**
 * Fills the week: the AI picks first, then Homely's own planner fills anything it left empty.
 * When the AI is busy, slow, or out of today's turns, Homely plans the whole thing and says so.
 */
export async function planWeek(input: PlanWeekInput, fetchMeals: (request: MealPlanRequest) => Promise<AiPlannedMeal[]> = fetchAiMeals): Promise<PlanWeekResult> {
  const kept = planToKeep(input.plan, input.days, input.mode, input.today);
  const request = buildPlanRequest(input, kept);
  if (request.slots.length === 0) return { plan: kept, added: 0, note: null };

  let next = kept;
  let note: string | null = null;
  if (request.candidates.length === 0) {
    note = "No recipes fit your diet and allergies yet, so there was nothing to plan with.";
  } else if (mealPlansLeftToday(input.today) === 0) {
    note = "You've used today's AI plans, so Homely planned this from your fridge on its own.";
  } else {
    try {
      const meals = await fetchMeals(request);
      recordMealPlan(input.today);
      for (const meal of meals) {
        if (mealsIn(next, meal.date, meal.slot).length === 0 && findRecipe(meal.id)) next = addMeal(next, meal.id, meal.date, meal.slot, meal.reason);
      }
    } catch {
      note = "Homely's AI is busy right now, so Homely planned this from your fridge on its own.";
    }
  }
  const before = next.length;
  next = generateLocally(input.items, next, input.cookLog, input.settings, input.days, input.today, input.library);
  const filledLocally = next.length - before;
  if (!note && filledLocally > 0) note = `Homely's AI left ${filledLocally} meal${filledLocally === 1 ? "" : "s"} empty, so Homely filled ${filledLocally === 1 ? "it" : "them"} from your fridge.`;
  return { plan: next, added: next.length - kept.length, note };
}
