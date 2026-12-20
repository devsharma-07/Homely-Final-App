import type { Recipe } from "./data/catalog";
import type { RecipeFilters } from "./recipeClient";

function searchWords(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter((word) => word.length > 0);
}

/** "eggs" should find "egg", and "tomatoes" should find "tomato". */
export function singular(word: string): string {
  return word.replace(/(es|s)$/, "");
}

/** True when the text has a word starting with this one, so "egg" finds "eggs" but not "veggie". */
export function hasWordStarting(text: string, word: string): boolean {
  return new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(text);
}

function containsAll(texts: string[], words: string[]): boolean {
  const haystack = texts.join(" ").toLowerCase();
  return words.every((word) => hasWordStarting(haystack, word) || hasWordStarting(haystack, singular(word)));
}

/** True when every word of the search appears in the recipe's name, cuisine, ingredients, or tags. */
export function matchesSearch(recipe: Recipe, query: string): boolean {
  const words = searchWords(query);
  if (words.length === 0) return true;
  return containsAll([recipe.name, recipe.cuisine, ...recipe.ingredients, ...recipe.tags], words);
}

/** True when the search names what the dish is built around: it's in the name or a main ingredient. */
export function isStarOfDish(recipe: Recipe, query: string): boolean {
  const words = searchWords(query);
  return words.length > 0 && containsAll([recipe.name, ...(recipe.mainIngredients ?? [])], words);
}

export interface GroupedResults<T> {
  /** "Egg dishes": the search is what the dish is built around. */
  dishes: T[];
  /** "Also uses eggs": the search is one ingredient among many. */
  alsoUses: T[];
}

/** Splits search results into dishes built around the search and dishes that just include it. */
export function groupResults<T extends Recipe>(results: T[], query: string): GroupedResults<T> {
  const dishes = results.filter((recipe) => isStarOfDish(recipe, query));
  const alsoUses = results.filter((recipe) => !dishes.includes(recipe) && containsAll(recipe.ingredients, searchWords(query)));
  // Results that matched only on cuisine or tags ("mediterranean", "vegan") aren't an ingredient search, so don't split them.
  if (dishes.length + alsoUses.length < results.length) return { dishes: results, alsoUses: [] };
  return { dishes, alsoUses };
}

/** "eggs" → "Egg dishes", "black beans" → "Black bean dishes". */
export function dishesLabel(query: string): string {
  const words = searchWords(query);
  words[words.length - 1] = singular(words[words.length - 1]);
  const phrase = words.join(" ");
  return `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)} dishes`;
}

export function matchesFilters(recipe: Recipe, filters: RecipeFilters): boolean {
  // Online recipes have no time or calories, so they can't be shown to fit those filters.
  if (recipe.web && (filters.maxMinutes || filters.maxCalories || (filters.cuisine && !recipe.web.cuisineKnown))) return false;
  if (filters.cuisine && recipe.cuisine !== filters.cuisine) return false;
  if (filters.maxMinutes && recipe.time > filters.maxMinutes) return false;
  if (filters.maxCalories && recipe.calories > filters.maxCalories) return false;
  return true;
}

export function hasActiveFilters(filters: RecipeFilters): boolean {
  return Boolean(filters.cuisine || filters.maxMinutes || filters.maxCalories);
}

/** Recipes matching the search and filters, keeping their existing order (best fridge match first). */
export function searchRecipes<T extends Recipe>(recipes: T[], query: string, filters: RecipeFilters): T[] {
  return recipes.filter((recipe) => matchesSearch(recipe, query) && matchesFilters(recipe, filters));
}

/** How many generated recipes to keep, apart from ones the user has cooked or logged. */
export const GENERATED_RECIPES_KEPT = 40;
