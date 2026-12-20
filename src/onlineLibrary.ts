// The whole online recipe library (TheMealDB), kept on this device so recommendations, the meal planner, and
// "Try something new" have hundreds of real dishes to choose from instead of Homely's 26.
// It's downloaded once a week, a letter at a time (the library's free API has no "everything" request).
import type { Recipe } from "./data/catalog";
import { setOnlineRecipes } from "./recipeLibrary";
import { mealToRecipe, type MealDbMeal } from "./webRecipes";
import { estimateFromTable, withEstimate } from "./webNutrition";

const API = "https://www.themealdb.com/api/json/v1/1";
const CACHE_KEY = "homely.onlineLibrary.v1";
const REFRESH_DAYS = 7;
const DAY_MS = 86_400_000;
const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");

// Desserts aren't meals, so they stay out of recommendations and the meal plan (search still finds them).
const LEFT_OUT_CATEGORIES = new Set(["Dessert"]);

interface SavedLibrary {
  savedAt: string;
  recipes: Recipe[];
}

/** Online recipes with a rough calorie estimate from Homely's ingredient table, so they can be ranked and planned. */
export function withTableEstimates(recipes: Recipe[]): Recipe[] {
  return recipes.map((recipe) => withEstimate(recipe, estimateFromTable(recipe), "table"));
}

/** The saved library, or null when there's none or it's unreadable. */
export function readSavedLibrary(storage: Storage | undefined = globalThis.localStorage): SavedLibrary | null {
  try {
    const saved = JSON.parse(storage?.getItem(CACHE_KEY) ?? "null") as Partial<SavedLibrary> | null;
    if (!saved || typeof saved.savedAt !== "string" || !Array.isArray(saved.recipes)) return null;
    const recipes = saved.recipes.filter((recipe) => typeof recipe?.id === "string" && recipe.id.startsWith("w-") && Array.isArray(recipe.ingredients));
    return { savedAt: saved.savedAt, recipes };
  } catch {
    return null;
  }
}

export function isStale(saved: SavedLibrary | null, now: Date = new Date()): boolean {
  return !saved || saved.recipes.length === 0 || now.getTime() - new Date(saved.savedAt).getTime() > REFRESH_DAYS * DAY_MS;
}

/** The saved library, ready to use, and shared with the rest of Homely (meal plan, nutrition, cooking). */
export function cachedOnlineLibrary(storage: Storage | undefined = globalThis.localStorage): Recipe[] {
  const recipes = withTableEstimates(readSavedLibrary(storage)?.recipes ?? []);
  setOnlineRecipes(recipes);
  return recipes;
}

async function mealsStartingWith(letter: string, signal?: AbortSignal): Promise<MealDbMeal[]> {
  const response = await fetch(`${API}/search.php?f=${letter}`, { signal });
  if (!response.ok) throw new Error(`Recipe library answered ${response.status}`);
  const body = (await response.json()) as { meals?: MealDbMeal[] | null | string };
  return Array.isArray(body.meals) ? body.meals : [];
}

/**
 * Downloads every meal in the library, turns them into Homely recipes, and saves them on this device.
 * Letters that fail are skipped, so a hiccup still leaves most of the library.
 */
export async function downloadOnlineLibrary(signal?: AbortSignal, storage: Storage | undefined = globalThis.localStorage, now: Date = new Date()): Promise<Recipe[]> {
  const pages = await Promise.allSettled(LETTERS.map((letter) => mealsStartingWith(letter, signal)));
  const seen = new Set<string>();
  const recipes = pages
    .flatMap((page) => (page.status === "fulfilled" ? page.value : []))
    .filter((meal) => {
      if (!meal?.idMeal || !meal.strMeal || seen.has(meal.idMeal) || LEFT_OUT_CATEGORIES.has(meal.strCategory?.trim() ?? "")) return false;
      seen.add(meal.idMeal);
      return true;
    })
    .map(mealToRecipe)
    .filter((recipe) => recipe.ingredients.length > 0 && recipe.steps.length > 0);
  if (recipes.length === 0) throw new Error("The recipe library sent no recipes.");
  try {
    storage?.setItem(CACHE_KEY, JSON.stringify({ savedAt: now.toISOString(), recipes } satisfies SavedLibrary));
  } catch {
    // Too big for this browser's storage: it's still used for this visit, and downloaded again next time.
  }
  const ready = withTableEstimates(recipes);
  setOnlineRecipes(ready);
  return ready;
}
