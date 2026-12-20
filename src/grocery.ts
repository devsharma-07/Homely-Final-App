import type { Cuisine, Recipe } from "./data/catalog";
import { addDays, daysUntil, toDateString } from "./expiry";
import { haveIngredientInFridge, itemMatchesIngredient, scoreRecipes, singularWord, type ScoredRecipe } from "./recommend";
import type { Category, CookEntry, FridgeItem, GroceryEntry, GroceryState, Settings } from "./types";
import { estimateFood, findFoodGuide } from "./foodGuide";
import { newId } from "./newId";
import { adjustStock, hasSome, levelOf, takeFromItem } from "./stock";
import { allRecipes, findRecipe } from "./recipeLibrary";



/** How many needed items it takes before Homely suggests a grocery run. */
export const SHOP_ALERT_THRESHOLD = 3;
/** Cooking older than this no longer counts as a meal you make. */
const RECENT_COOKING_DAYS = 30;
/** How long "Not needed" hides an automatic suggestion. */
const HIDE_DAYS = 7;

/**
 * The same key for the same food however it's written: "Bananas", "banana", and " Banana " are all "banana".
 * The grocery list and "Done shopping" match items by this, so a bought food joins the one already in the fridge.
 */
export function groceryKey(name: string): string {
  return name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(singularWord)
    .join(" ");
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Best guess at a category for an ingredient name like "soy sauce" or "lime". Unknown foods count as Produce. */
export function guessCategory(name: string): Category {
  return findFoodGuide(name)?.category ?? "Produce";
}

/**
 * Takes what a recipe used out of the fridge, soonest-expiring first: the pieces it names from counted food
 * ("3 eggs"), and the measured amount from packages with a known size ("1 cup" of a 2 kg bag of flour).
 * Packages without a size are left alone, since Homely can't tell how much was used.
 */
export function takeIngredients(items: FridgeItem[], recipe: Recipe, today: Date = new Date()): { items: FridgeItem[]; used: string[] } {
  let next = [...items];
  const used: string[] = [];
  for (const ingredient of recipe.ingredients) {
    const candidates = next.filter((item) => hasSome(item) && itemMatchesIngredient(item.name, ingredient));
    const fresh = candidates.filter((item) => daysUntil(item.expiry, today) >= 0).sort((a, b) => a.expiry.localeCompare(b.expiry));
    // Fresh food first, soonest-expiring first; expired food only when that's all there is (the recipe flagged it).
    const match = fresh[0] ?? [...candidates].sort((a, b) => b.expiry.localeCompare(a.expiry))[0];
    if (!match) continue;
    const { item, changed } = takeFromItem(match, ingredient, recipe.amounts?.[ingredient]);
    if (!changed) continue;
    next = next.map((candidate) => (candidate.id === match.id ? item : candidate));
    used.push(match.name);
  }
  return { items: next, used };
}

export interface AutoGroceryItem {
  key: string;
  name: string;
  category: Category;
  reason: string;
  kind: "low" | "meal";
}

function lowStockReason(item: FridgeItem, today: Date): string | null {
  if (daysUntil(item.expiry, today) < 0) return "Expired";
  if (!hasSome(item)) return "Used up";
  if (levelOf(item) === "low") return "Running low";
  if (item.unit === "count" && item.quantity <= 1) return "Last one left";
  return null;
}

/** How many times each recipe was cooked in the last month, most-made first. */
export function recentCooking(cookLog: CookEntry[], today: Date = new Date()): { recipe: Recipe; count: number }[] {
  const since = addDays(today, -RECENT_COOKING_DAYS);
  const counts = new Map<string, number>();
  for (const entry of cookLog) {
    // Leftovers eaten without cooking don't make a recipe one "you make".
    if (entry.cooked === false) continue;
    if (toDateString(new Date(entry.cookedAt)) >= since) counts.set(entry.recipeId, (counts.get(entry.recipeId) ?? 0) + 1);
  }
  return [...counts]
    .map(([id, count]) => ({ recipe: findRecipe(id), count }))
    .filter((entry): entry is { recipe: Recipe; count: number } => entry.recipe !== undefined)
    .sort((a, b) => b.count - a.count);
}

/** Groceries Homely thinks you need: things running out, and missing ingredients for meals you make. */
export function autoGroceryItems(items: FridgeItem[], cookLog: CookEntry[], today: Date = new Date()): AutoGroceryItem[] {
  const result = new Map<string, AutoGroceryItem>();
  const wellStocked = new Set(items.filter((item) => lowStockReason(item, today) === null).map((item) => groceryKey(item.name)));

  for (const item of items) {
    const reason = lowStockReason(item, today);
    const key = groceryKey(item.name);
    if (reason && !wellStocked.has(key) && !result.has(key)) {
      result.set(key, { key, name: item.name, category: item.category, reason, kind: "low" });
    }
  }

  for (const { recipe, count } of recentCooking(cookLog, today)) {
    for (const ingredient of recipe.ingredients) {
      const key = groceryKey(ingredient);
      if (result.has(key) || haveIngredientInFridge(items, ingredient, today)) continue;
      const alreadyLow = [...result.values()].some((entry) => itemMatchesIngredient(entry.name, ingredient));
      if (alreadyLow) continue;
      result.set(key, {
        key,
        name: capitalize(ingredient),
        category: guessCategory(ingredient),
        reason: `For ${recipe.name} (made ${count}×)`,
        kind: "meal",
      });
    }
  }
  return [...result.values()];
}

/** Something still to buy: an automatic suggestion or an item added by hand, not yet checked off. */
export interface ToBuyItem {
  key: string;
  name: string;
  category: Category;
  reason: string;
  /** Why it's on the list: running low or expired, missing for a meal you cook, or added by hand. */
  source: "low" | "meal" | "added";
}

export interface GroceryList {
  auto: AutoGroceryItem[];
  added: GroceryEntry[];
  /**
   * Everything still to buy. The grocery list, the dashboard's shopping alert, the tab badge,
   * and "Restock soon" all read this one list, so their counts always agree.
   */
  toBuy: ToBuyItem[];
  /** Number of items still to buy (not checked off); always toBuy.length. */
  remaining: number;
}

/** The full grocery list: automatic suggestions (minus hidden ones) plus items added by hand. */
export function buildGroceryList(items: FridgeItem[], cookLog: CookEntry[], grocery: GroceryState, today: Date = new Date()): GroceryList {
  const todayString = toDateString(today);
  const addedKeys = new Set(grocery.added.map((entry) => groceryKey(entry.name)));
  const auto = autoGroceryItems(items, cookLog, today).filter(
    (item) => !addedKeys.has(item.key) && !(grocery.hiddenUntil[item.key] && grocery.hiddenUntil[item.key] > todayString),
  );
  const checked = new Set(grocery.checked);
  const toBuy: ToBuyItem[] = [
    ...auto.map(({ key, name, category, reason, kind }) => ({ key, name, category, reason, source: kind })),
    ...grocery.added.map(({ name, category, reason }) => ({ key: groceryKey(name), name, category, reason, source: "added" as const })),
  ].filter((item) => !checked.has(item.key));
  return { auto, added: grocery.added, toBuy, remaining: toBuy.length };
}

export function shouldSuggestShopping(list: GroceryList, snoozedUntil: string | null, today: Date = new Date()): boolean {
  if (snoozedUntil && snoozedUntil > toDateString(today)) return false;
  return list.remaining >= SHOP_ALERT_THRESHOLD;
}

export function hideUntil(today: Date = new Date()): string {
  return addDays(today, HIDE_DAYS);
}

/**
 * Turns checked-off groceries into fridge items. Used-up or expired items with
 * the same name are replaced (keeping their unit), and an item you still have
 * some of just gets one more, so nothing bought lands straight back on the list.
 */
/**
 * The unit a bought item goes into the fridge in: the unit it had last time, or the food guide's ("dozen" for eggs,
 * "bag" for spinach). A single counted thing is an "item", since 1 "count" would read as "last one left"
 * and put it straight back on the list.
 */
export function groceryUnit(name: string, category: Category, items: FridgeItem[], quantity: number): string {
  const key = groceryKey(name);
  const previous = items.find((item) => groceryKey(item.name) === key);
  if (previous && previous.unit !== "count") return previous.unit;
  const estimate = estimateFood(name, category);
  if (estimate.known && estimate.unit !== "count") return estimate.unit;
  return quantity > 1 && (estimate.known || previous) ? "count" : "item";
}

const UNCOUNTED_UNITS = new Set(["count", "item", ""]);
const SAME_PLURAL = new Set(["dozen", "lb", "oz", "kg", "g", "ml", "l", "fl oz"]);

/** "bags", "dozen", or "" for things counted one by one: the word after the number on the grocery list. */
export function groceryUnitLabel(unit: string, quantity: number): string {
  const lower = unit.trim().toLowerCase();
  if (UNCOUNTED_UNITS.has(lower)) return "";
  if (quantity === 1 || SAME_PLURAL.has(lower) || lower.endsWith("s")) return lower;
  return /(x|ch|sh)$/.test(lower) ? `${lower}es` : `${lower}s`;
}

export function shopCheckedItems(
  items: FridgeItem[],
  list: GroceryList,
  checkedKeys: string[],
  now: Date = new Date(),
  amounts: Record<string, number> = {},
): { items: FridgeItem[]; boughtKeys: string[] } {
  const checked = new Set(checkedKeys);
  const bought = [
    ...list.auto.map((item) => ({ key: item.key, name: item.name, category: item.category })),
    ...list.added.map((entry) => ({ key: groceryKey(entry.name), name: entry.name, category: entry.category })),
  ].filter((entry) => checked.has(entry.key));

  const boughtKeys = new Set(bought.map((entry) => entry.key));
  const isGone = (item: FridgeItem) => !hasSome(item) || daysUntil(item.expiry, now) < 0;
  let next = items.filter((item) => !(boughtKeys.has(groceryKey(item.name)) && isGone(item)));

  for (const entry of bought) {
    const quantity = amounts[entry.key] ?? 1;
    const stillHave = next.find((item) => groceryKey(item.name) === entry.key);
    if (stillHave) {
      // More pieces or packages; a package bought because it ran low is full again.
      const added = adjustStock(stillHave, quantity);
      // A single "item" becomes a count once there's more than one ("7 count", not "7 item").
      const restocked = added.unit === "item" && added.quantity > 1 ? { ...added, unit: "count" } : added;
      next = next.map((item) => (item.id === stillHave.id ? (restocked.packageSize ? restocked : { ...restocked, level: undefined }) : item));
      continue;
    }
    const replaced = items.find((item) => groceryKey(item.name) === entry.key);
    const estimate = estimateFood(entry.name, entry.category);
    next.push({
      id: newId(),
      name: entry.name,
      category: entry.category,
      quantity,
      unit: groceryUnit(entry.name, entry.category, items, quantity),
      expiry: addDays(now, estimate.days),
      addedAt: now.toISOString(),
      expirySource: "grocery",
      expiryNote: estimate.note,
      // The same size as last time, full.
      ...(replaced?.packageSize ? { packageSize: replaced.packageSize } : {}),
    });
  }
  return { items: next, boughtKeys: [...boughtKeys] };
}

/** Cuisines the user actually cooks, most-cooked first. */
export function learnedCuisines(cookLog: CookEntry[]): { cuisine: Cuisine; count: number }[] {
  const counts = new Map<Cuisine, number>();
  for (const entry of cookLog) {
    const recipe = findRecipe(entry.recipeId);
    if (recipe) counts.set(recipe.cuisine, (counts.get(recipe.cuisine) ?? 0) + 1);
  }
  return [...counts].map(([cuisine, count]) => ({ cuisine, count })).sort((a, b) => b.count - a.count);
}

export interface ExploreSuggestion {
  recipe: ScoredRecipe;
  reason: string;
}

/**
 * Recipes the user hasn't made yet, ranked by what they said they like and
 * what their cooking shows they like, then by how much of it is in the fridge.
 */
export function exploreRecipes(
  items: FridgeItem[],
  settings: Settings,
  cookLog: CookEntry[],
  today: Date = new Date(),
  limit = 4,
  library: Recipe[] = allRecipes(),
): ExploreSuggestion[] {
  const cookedIds = new Set(cookLog.map((entry) => entry.recipeId));
  const cooked = library.filter((recipe) => cookedIds.has(recipe.id));
  const learned = new Map(learnedCuisines(cookLog).map(({ cuisine, count }) => [cuisine, count]));

  return scoreRecipes(items, settings, today, library)
    .filter((recipe) => !cookedIds.has(recipe.id))
    .map((recipe) => {
      const lovedFoods = settings.favoriteFoods.filter((food) => recipe.ingredients.some((ingredient) => itemMatchesIngredient(ingredient, food)));
      const learnedCount = learned.get(recipe.cuisine) ?? 0;
      const likesCuisine = settings.cuisines.includes(recipe.cuisine);
      const similar = cooked
        .map((other) => ({ other, shared: other.ingredients.filter((ingredient) => recipe.ingredients.includes(ingredient)).length }))
        .sort((a, b) => b.shared - a.shared)[0];

      const fittedGoal = settings.goals.find((goal) => recipe.goalTags.includes(goal));
      // A food you named is a stronger signal than a whole cuisine you like.
      const score =
        lovedFoods.length * 4 +
        Math.min(learnedCount, 3) * 1.5 +
        (likesCuisine ? 3 : 0) +
        Math.min(similar?.shared ?? 0, 3) * 0.5 +
        (fittedGoal ? 1 : 0) +
        recipe.matchPercent / 50;

      let reason = `Fits your ${(fittedGoal ?? settings.goals[0]).toLowerCase()} goal`;
      if (similar && similar.shared >= 2) reason = `Similar to ${similar.other.name}, which you made`;
      if (likesCuisine) reason = `Because you like ${recipe.cuisine} food`;
      if (learnedCount > 0) reason = `You've been cooking ${recipe.cuisine}`;
      if (lovedFoods.length > 0) reason = `Uses ${lovedFoods[0]}, which you love`;
      return { recipe, reason, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ recipe, reason }) => ({ recipe, reason }));
}

/** Grocery entries for a recipe's missing ingredients. */
export function missingIngredientEntries(recipe: ScoredRecipe): GroceryEntry[] {
  return recipe.missing.map((ingredient) => ({
    id: newId(),
    name: capitalize(ingredient),
    category: guessCategory(ingredient),
    reason: `To try ${recipe.name}`,
  }));
}
