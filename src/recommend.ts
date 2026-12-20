import { ALLERGEN_KEYWORDS, GOAL_SHOPPING, type Recipe, type ShoppingPick } from "./data/catalog";
import { daysUntil, SOON_THRESHOLD_DAYS } from "./expiry";
import { allRecipes } from "./recipeLibrary";
import { amountHave, amountNeeded, formatStockAmount, hasSome } from "./stock";
import type { FridgeItem, Settings } from "./types";

/** "berries" → "berry", "tomatoes" → "tomato", "eggs" → "egg"; short words and "-ss" words stay as they are. */
export function singularWord(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith("ies")) return word.slice(0, -3) + "y"; // berries -> berry
  if (word.endsWith("oes")) return word.slice(0, -2); // tomatoes -> tomato
  if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1); // eggs -> egg
  return word;
}

/** Lowercase singular words, so "Large Eggs" and "egg" compare equal. */
function words(text: string): string[] {
  return text.toLowerCase().split(/[^a-z]+/).filter(Boolean).map(singularWord);
}

/** True when every word of a recipe ingredient appears in the item's name ("eggs" matches "Large brown eggs"). */
export function itemMatchesIngredient(itemName: string, ingredient: string): boolean {
  const itemWords = new Set(words(itemName));
  const needed = words(ingredient);
  return needed.length > 0 && needed.every((word) => itemWords.has(word));
}

/** Items past their date, and items expiring within a few days. */
export function expiringItems(items: FridgeItem[], today: Date = new Date()): { expired: FridgeItem[]; soon: FridgeItem[] } {
  const expired: FridgeItem[] = [];
  const soon: FridgeItem[] = [];
  for (const item of items) {
    const days = daysUntil(item.expiry, today);
    if (days < 0) expired.push(item);
    else if (days <= SOON_THRESHOLD_DAYS) soon.push(item);
  }
  return { expired, soon };
}

/** Fresh items: not expired and not used up. The grocery list and shopping picks go by these. */
export function usableItems(items: FridgeItem[], today: Date = new Date()): FridgeItem[] {
  return items.filter((item) => hasSome(item) && daysUntil(item.expiry, today) >= 0);
}

/**
 * Everything with some left, expired or not. Recipe matching counts expired food as available (it's often still fine),
 * and flags it so the person checks it before cooking.
 */
export function availableItems(items: FridgeItem[]): FridgeItem[] {
  return items.filter(hasSome);
}

/** "expired yesterday" or "expired 5 days ago". */
export function expiredLabel(daysAgo: number): string {
  return daysAgo <= 1 ? "expired yesterday" : `expired ${daysAgo} days ago`;
}

// Words that can come before "water" and still mean water from the tap (not sparkling or coconut water).
const TAP_WATER_WORDS = new Set(["cold", "warm", "hot", "boiling", "lukewarm", "tap", "filtered", "ice", "iced", "room", "temperature", "plain"]);

/** Plain water comes from the tap, so recipes never list it as missing and it never goes on the grocery list (Dev's request). */
export function isTapWater(ingredient: string): boolean {
  const words = ingredient.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
  return words.at(-1) === "water" && words.slice(0, -1).every((word) => TAP_WATER_WORDS.has(word));
}

function haveIngredient(usable: FridgeItem[], ingredient: string): boolean {
  return usable.some((item) => itemMatchesIngredient(item.name, ingredient));
}

export function dietAllows(recipe: Recipe, diet: Settings["diet"]): boolean {
  const tags = recipe.tags;
  switch (diet) {
    case "Omnivore":
      return true;
    case "Vegan":
      return tags.includes("vegan");
    case "Vegetarian":
      return tags.includes("vegetarian") || tags.includes("vegan");
    case "Pescatarian":
      return tags.includes("pescatarian") || tags.includes("vegetarian") || tags.includes("vegan");
    case "Keto":
      return tags.includes("keto");
    case "Paleo":
      return tags.includes("paleo");
  }
}

/** A recipe ingredient that only expired food in the fridge covers. */
export interface ExpiredIngredient {
  ingredient: string;
  /** The fridge item it would come from, like "Eggs". */
  itemName: string;
  daysAgo: number;
}

/** A recipe ingredient the fridge has, but not enough of, like eggs: have 2, need 3. */
export interface ShortIngredient {
  ingredient: string;
  have: string;
  need: string;
}

/**
 * Null when the fridge has enough of an ingredient (or Homely can't tell, like a bag with no size),
 * otherwise how much it has and how much the recipe needs, from the item with the most.
 */
export function shortfall(available: FridgeItem[], ingredient: string, recipeAmount: string | undefined): ShortIngredient | null {
  let best: ShortIngredient | null = null;
  let bestHave = -1;
  for (const item of available.filter((candidate) => itemMatchesIngredient(candidate.name, ingredient))) {
    const need = amountNeeded(item, ingredient, recipeAmount);
    const have = amountHave(item);
    if (need === null || have === null || have >= need - 1e-9) return null;
    if (have > bestHave) {
      bestHave = have;
      best = { ingredient, have: formatStockAmount(item, have), need: formatStockAmount(item, need) };
    }
  }
  return best;
}

export interface ScoredRecipe extends Recipe {
  /** Ingredients not in the fridge, or not enough of them (those are also in `short`). */
  missing: string[];
  short: ShortIngredient[];
  matchPercent: number;
  /** True when the recipe uses something that expires within a few days. */
  usesExpiringSoon: boolean;
  /** Ingredients covered only by expired food: counted as available, but worth checking before cooking. */
  expired: ExpiredIngredient[];
}

/** Scores every recipe in `library` (built-in plus generated by default) against the fridge, best match first. */
export function scoreRecipes(items: FridgeItem[], settings: Settings, today: Date = new Date(), library: Recipe[] = allRecipes()): ScoredRecipe[] {
  const usable = usableItems(items, today);
  const available = availableItems(items);
  const expiredOnly = available.filter((item) => daysUntil(item.expiry, today) < 0);
  const expiringSoon = usable.filter((item) => daysUntil(item.expiry, today) <= SOON_THRESHOLD_DAYS);
  return library.filter(
    (recipe) => dietAllows(recipe, settings.diet) && !recipe.allergens.some((allergen) => settings.allergies.includes(allergen)),
  )
    .map((recipe) => {
      const absent = recipe.ingredients.filter((ingredient) => !isTapWater(ingredient) && !haveIngredient(available, ingredient));
      const short = recipe.ingredients
        .filter((ingredient) => !isTapWater(ingredient) && !absent.includes(ingredient))
        .flatMap((ingredient) => shortfall(available, ingredient, recipe.amounts?.[ingredient]) ?? []);
      const missing = recipe.ingredients.filter((ingredient) => absent.includes(ingredient) || short.some((entry) => entry.ingredient === ingredient));
      const matched = recipe.ingredients.length - missing.length;
      const expired = recipe.ingredients.flatMap((ingredient): ExpiredIngredient[] => {
        if (isTapWater(ingredient) || haveIngredient(usable, ingredient)) return [];
        // The most recently expired match: the one most likely to still be good.
        const item = expiredOnly.filter((candidate) => itemMatchesIngredient(candidate.name, ingredient)).sort((a, b) => b.expiry.localeCompare(a.expiry))[0];
        return item ? [{ ingredient, itemName: item.name, daysAgo: -daysUntil(item.expiry, today) }] : [];
      });
      return {
        ...recipe,
        missing,
        short,
        matchPercent: Math.round((matched / recipe.ingredients.length) * 100),
        usesExpiringSoon: recipe.ingredients.some((ingredient) => haveIngredient(expiringSoon, ingredient)),
        expired,
      };
    })
    .sort(
      (a, b) =>
        b.matchPercent - a.matchPercent ||
        goalsFitted(b, settings) - goalsFitted(a, settings) ||
        Number(b.usesExpiringSoon) - Number(a.usesExpiringSoon) ||
        a.missing.length - b.missing.length,
    );
}

/** True when a recipe uses one of the foods the person said they love. */
function hasFavoriteFood(recipe: Recipe, settings: Settings): boolean {
  const name = recipe.name.toLowerCase();
  return settings.favoriteFoods.some((food) => name.includes(food) || recipe.ingredients.some((ingredient) => ingredient.includes(food)));
}

/**
 * "Recommended for you": how much of it the fridge covers, plus a strong pull toward the cuisines the person
 * likes (so picking Indian really changes the list), and smaller ones toward favorite foods, goals, and
 * food that's about to expire.
 */
export function rankForYou(recipes: ScoredRecipe[], settings: Settings): ScoredRecipe[] {
  const score = (recipe: ScoredRecipe) =>
    recipe.matchPercent +
    (settings.cuisines.includes(recipe.cuisine) && (!recipe.web || recipe.web.cuisineKnown) ? 50 : 0) +
    (hasFavoriteFood(recipe, settings) ? 15 : 0) +
    goalsFitted(recipe, settings) * 5 +
    (recipe.usesExpiringSoon ? 10 : 0) -
    (recipe.expired.length > 0 ? 10 : 0);
  return recipes
    .map((recipe) => ({ recipe, score: score(recipe) }))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.recipe);
}

/** How many of the user's goals a recipe suits. */
function goalsFitted(recipe: Recipe, settings: Settings): number {
  return settings.goals.filter((goal) => recipe.goalTags.includes(goal)).length;
}

export function haveIngredientInFridge(items: FridgeItem[], ingredient: string, today: Date = new Date()): boolean {
  return isTapWater(ingredient) || haveIngredient(usableItems(items, today), ingredient);
}

function conflictsWithAllergies(name: string, settings: Settings): boolean {
  const lower = name.toLowerCase();
  return settings.allergies.some((allergy) => ALLERGEN_KEYWORDS[allergy].some((keyword) => lower.includes(keyword)));
}

// Several goals can add up to a dozen picks; the side panel stays short.
const MAX_SHOPPING_PICKS = 6;

/** Picks for each of the user's goals (no repeats) that they don't already have and aren't allergic to. */
export function shoppingSuggestions(items: FridgeItem[], settings: Settings, today: Date = new Date()): ShoppingPick[] {
  const usable = usableItems(items, today);
  return settings.goals
    .flatMap((goal) => GOAL_SHOPPING[goal])
    .filter((pick, index, all) => all.findIndex((other) => other.name === pick.name) === index)
    .filter((pick) => !haveIngredient(usable, pick.name) && !conflictsWithAllergies(pick.name, settings))
    .slice(0, MAX_SHOPPING_PICKS);
}

