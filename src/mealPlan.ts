// The weekly meal plan: which recipe goes in which meal on which day, and what the fridge will hold by then.
// Homely "cooks" the earlier planned meals in order, so Thursday's dinner is judged against what Monday to
// Thursday lunch leave behind, and food that will have expired by a day doesn't count as fresh on it.
import type { Recipe } from "./data/catalog";
import { addDays, daysUntil, SOON_THRESHOLD_DAYS, toDateString } from "./expiry";
import { takeIngredients } from "./grocery";
import { newId } from "./newId";
import { allRecipes, findRecipe } from "./recipeLibrary";
import { isTapWater, itemMatchesIngredient, scoreRecipes, usableItems, type ScoredRecipe } from "./recommend";
import { MEAL_SLOTS, type CookEntry, type FridgeItem, type MealSlot, type PlannedMeal, type Settings } from "./types";

export const DAYS_IN_PLAN = 7;

export const SLOT_LABELS: Record<MealSlot, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snacks" };

/** A YYYY-MM-DD string as a local date. */
export function parseDate(date: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
}

/** The 7 days shown: starting today, moved a week at a time by `weekOffset` (-1 is last week). */
export function planDays(today: Date, weekOffset = 0): string[] {
  return Array.from({ length: DAYS_IN_PLAN }, (_, index) => addDays(today, weekOffset * DAYS_IN_PLAN + index));
}

/** "Sun 6", the short label on each day. */
export function shortDayLabel(date: string): { weekday: string; day: number } {
  const parsed = parseDate(date);
  return { weekday: parsed.toLocaleDateString(undefined, { weekday: "short" }), day: parsed.getDate() };
}

/** "Dec 6 – Dec 12". */
export function rangeLabel(days: string[]): string {
  const format = (date: string) => parseDate(date).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `${format(days[0])} – ${format(days[days.length - 1])}`;
}

export function mealsIn(plan: PlannedMeal[], date: string, slot: MealSlot): PlannedMeal[] {
  return plan.filter((meal) => meal.date === date && meal.slot === slot);
}

const slotIndex = (slot: MealSlot) => MEAL_SLOTS.indexOf(slot);

/** Earlier days first, then breakfast, lunch, dinner, snacks. */
function comesBefore(meal: PlannedMeal, date: string, slot: MealSlot): boolean {
  return meal.date < date || (meal.date === date && slotIndex(meal.slot) < slotIndex(slot));
}

function byTime(a: PlannedMeal, b: PlannedMeal): number {
  return a.date.localeCompare(b.date) || slotIndex(a.slot) - slotIndex(b.slot);
}

/** True when the person already cooked or logged this recipe on the planned day. */
export function isEaten(meal: PlannedMeal, cookLog: CookEntry[]): boolean {
  return cookLog.some((entry) => entry.recipeId === meal.recipeId && toDateString(new Date(entry.cookedAt)) === meal.date);
}

/**
 * What the fridge should hold just before a meal: today's fridge, minus what every earlier planned meal
 * from today on uses. Meals already cooked are in the fridge's numbers, so they aren't taken out twice.
 */
export function fridgeBefore(items: FridgeItem[], plan: PlannedMeal[], cookLog: CookEntry[], date: string, slot: MealSlot, today: Date): FridgeItem[] {
  const todayString = toDateString(today);
  return plan
    .filter((meal) => meal.date >= todayString && comesBefore(meal, date, slot) && !isEaten(meal, cookLog))
    .sort(byTime)
    .reduce((fridge, meal) => {
      const recipe = findRecipe(meal.recipeId);
      return recipe ? takeIngredients(fridge, recipe, parseDate(meal.date)).items : fridge;
    }, items);
}

export type MealStatus = { kind: "eaten" } | { kind: "past" } | { kind: "ready"; expired: boolean } | { kind: "missing"; count: number; names: string[] };

/** Ready or Missing 2 for one recipe, against a fridge. Stock only, so the person's diet never hides a recipe they chose. */
function statusAgainst(recipe: Recipe | undefined, fridge: FridgeItem[], date: string): MealStatus {
  const [scored] = recipe ? scoreRecipes(fridge, ANY_DIET, parseDate(date), [recipe]) : [];
  if (!scored) return { kind: "missing", count: 0, names: [] };
  return scored.missing.length === 0 ? { kind: "ready", expired: scored.expired.length > 0 } : { kind: "missing", count: scored.missing.length, names: scored.missing };
}

/**
 * The status of every meal on `days`: Eaten, Not logged (a day gone by), Ready, or Missing 2.
 * Walks the plan in order from today, taking out what each meal uses, so each is judged against what will be left.
 */
export function planStatuses(items: FridgeItem[], plan: PlannedMeal[], cookLog: CookEntry[], days: string[], today: Date): Map<string, MealStatus> {
  const todayString = toDateString(today);
  const shown = new Set(days);
  const lastDay = days[days.length - 1];
  const statuses = new Map<string, MealStatus>();
  let fridge = items;
  for (const meal of plan.filter((candidate) => candidate.date <= lastDay).sort(byTime)) {
    if (isEaten(meal, cookLog)) {
      if (shown.has(meal.date)) statuses.set(meal.id, { kind: "eaten" });
      continue;
    }
    if (meal.date < todayString) {
      if (shown.has(meal.date)) statuses.set(meal.id, { kind: "past" });
      continue;
    }
    const recipe = findRecipe(meal.recipeId);
    if (shown.has(meal.date)) statuses.set(meal.id, statusAgainst(recipe, fridge, meal.date));
    if (recipe) fridge = takeIngredients(fridge, recipe, parseDate(meal.date)).items;
  }
  return statuses;
}

const ANY_DIET: Settings = { diet: "Omnivore", goals: [], calorieGoal: 2200, allergies: [], cuisines: [], favoriteFoods: [] };

export function statusLabel(status: MealStatus): string {
  switch (status.kind) {
    case "eaten":
      return "Eaten";
    case "past":
      return "Not logged";
    case "ready":
      return status.expired ? "Check expired food" : "Ready";
    case "missing":
      return `Missing ${status.count}`;
  }
}

const BREAKFAST_WORDS = /\b(oat|oats|oatmeal|pancakes?|parfait|omelette|omelet|toast|granola|smoothie|waffles?|breakfast|scrambled|cereal|muffins?|bagel|shakshuka)\b/i;

/** Which meals a recipe suits: breakfast dishes, small snacks, or a lunch or dinner. */
export function suitedSlots(recipe: Recipe): MealSlot[] {
  if (recipe.cuisine === "Breakfast" || BREAKFAST_WORDS.test(recipe.name)) return ["breakfast"];
  if (recipe.ingredients.length <= 2 || (recipe.calories > 0 && recipe.calories < 250)) return ["snack"];
  return ["lunch", "dinner"];
}

/** The soonest-expiring food a recipe would use up, if any expires within a few days of `date`. */
function expiringUse(recipe: Recipe, fridge: FridgeItem[], date: Date): FridgeItem | null {
  const fresh = usableItems(fridge, date)
    .filter((item) => daysUntil(item.expiry, date) <= SOON_THRESHOLD_DAYS)
    .sort((a, b) => a.expiry.localeCompare(b.expiry));
  return fresh.find((item) => recipe.ingredients.some((ingredient) => !isTapWater(ingredient) && itemMatchesIngredient(item.name, ingredient))) ?? null;
}

export interface MealSuggestion {
  recipe: ScoredRecipe;
  /** "Uses spinach before it expires", "Ready with what you'll have", or "Missing 2". */
  reason: string;
  /** True when it uses food that's about to expire. */
  savesFood: boolean;
  slots: MealSlot[];
}

function reasonFor(recipe: ScoredRecipe, expiring: FridgeItem | null): string {
  if (expiring) return `Uses ${expiring.name.toLowerCase()} before it expires`;
  if (recipe.missing.length === 0) return "Ready with what you'll have";
  return `Missing ${recipe.missing.length}`;
}

/**
 * Recipes for one meal (or a whole day when `slot` is null), judged against what the fridge will hold then,
 * filtered to the person's diet and allergies, and weighted toward food about to expire.
 * Recipes already in the week rank lower so the plan doesn't repeat itself.
 */
export function suggestMeals(
  items: FridgeItem[],
  plan: PlannedMeal[],
  cookLog: CookEntry[],
  settings: Settings,
  date: string,
  slot: MealSlot | null,
  today: Date,
  library: Recipe[] = allRecipes(),
): MealSuggestion[] {
  return rankForFridge(fridgeBefore(items, plan, cookLog, date, slot ?? "breakfast", today), plan, settings, date, slot, library);
}

/** suggestMeals, for a fridge already worked out. */
function rankForFridge(fridge: FridgeItem[], plan: PlannedMeal[], settings: Settings, date: string, slot: MealSlot | null, library: Recipe[]): MealSuggestion[] {
  const day = parseDate(date);
  const week = new Set(planDays(day, 0).concat(planDays(day, -1)));
  const plannedNearby = new Set(plan.filter((meal) => week.has(meal.date)).map((meal) => meal.recipeId));
  return scoreRecipes(fridge, settings, day, library)
    .map((recipe) => {
      const expiring = expiringUse(recipe, fridge, day);
      const slots = suitedSlots(recipe);
      const goals = settings.goals.filter((goal) => recipe.goalTags.includes(goal)).length;
      const score =
        recipe.matchPercent +
        (expiring ? 25 : 0) +
        goals * 5 +
        (slot === null ? 0 : slots.includes(slot) ? 20 : -40) -
        (plannedNearby.has(recipe.id) ? 30 : 0) -
        recipe.expired.length * 10;
      return { suggestion: { recipe, reason: reasonFor(recipe, expiring), savesFood: expiring !== null, slots }, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.suggestion);
}

export function addMeal(plan: PlannedMeal[], recipeId: string, date: string, slot: MealSlot, reason?: string): PlannedMeal[] {
  return [...plan, { id: newId(), date, slot, recipeId, ...(reason ? { reason } : {}) }];
}

/** Moves a meal to another day or meal. Its reason is dropped, since it was about the old spot. */
export function moveMeal(plan: PlannedMeal[], id: string, date: string, slot: MealSlot): PlannedMeal[] {
  return plan.map((meal) => (meal.id === id ? { id: meal.id, recipeId: meal.recipeId, date, slot } : meal));
}

export function removePlannedMeal(plan: PlannedMeal[], id: string): PlannedMeal[] {
  return plan.filter((meal) => meal.id !== id);
}

export type GenerateMode = "fill" | "replace";

/** The plan with this week's meals taken out ("replace"), or as it is ("fill"). Past days are never touched. */
export function planToKeep(plan: PlannedMeal[], days: string[], mode: GenerateMode, today: Date): PlannedMeal[] {
  if (mode === "fill") return plan;
  const todayString = toDateString(today);
  return plan.filter((meal) => !days.includes(meal.date) || meal.date < todayString);
}

/** Every meal slot in `days` from today on that has nothing planned. */
export function emptySlots(plan: PlannedMeal[], days: string[], today: Date): { date: string; slot: MealSlot }[] {
  const todayString = toDateString(today);
  return days
    .filter((date) => date >= todayString)
    .flatMap((date) => MEAL_SLOTS.filter((slot) => mealsIn(plan, date, slot).length === 0).map((slot) => ({ date, slot })));
}

/**
 * Homely's own planner, used when the AI is busy and for any slot the AI leaves empty: goes through the week
 * in order, picking the best suggestion for each empty meal and "cooking" it before planning the next.
 */
export function generateLocally(
  items: FridgeItem[],
  plan: PlannedMeal[],
  cookLog: CookEntry[],
  settings: Settings,
  days: string[],
  today: Date,
  library: Recipe[] = allRecipes(),
): PlannedMeal[] {
  const todayString = toDateString(today);
  const upcoming = days.filter((date) => date >= todayString);
  if (upcoming.length === 0) return plan;
  // Walks the week once, keeping a running fridge: each meal (kept or new) is "cooked" before the next is chosen.
  let fridge = fridgeBefore(items, plan, cookLog, upcoming[0], "breakfast", today);
  let next = plan;
  for (const date of upcoming) {
    for (const slot of MEAL_SLOTS) {
      if (mealsIn(next, date, slot).length === 0) {
        const [best] = rankForFridge(fridge, next, settings, date, slot, library);
        if (best) next = addMeal(next, best.recipe.id, date, slot, best.reason);
      }
      for (const meal of mealsIn(next, date, slot).filter((planned) => !isEaten(planned, cookLog))) {
        const recipe = findRecipe(meal.recipeId);
        if (recipe) fridge = takeIngredients(fridge, recipe, parseDate(date)).items;
      }
    }
  }
  return next;
}

const SAVES_FOOD = /^Uses (.+) before (?:it expires|they expire)$/;

/** True for reasons about using food before it goes off, the ones worth showing in the short week view. */
export function savesFoodReason(reason: string | undefined): boolean {
  return SAVES_FOOD.test(reason ?? "");
}

/** "5 of 7 days planned · uses spinach and chicken before they expire". */
export function weekSummary(plan: PlannedMeal[], days: string[]): { planned: number; days: number; savedFoods: string[] } {
  const inWeek = plan.filter((meal) => days.includes(meal.date));
  const savedFoods = inWeek
    .map((meal) => SAVES_FOOD.exec(meal.reason ?? "")?.[1])
    .filter((food, index, all): food is string => Boolean(food) && all.indexOf(food) === index);
  return { planned: inWeek.length, days: new Set(inWeek.map((meal) => meal.date)).size, savedFoods };
}
