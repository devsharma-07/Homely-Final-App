// Real recipes from TheMealDB (themealdb.com), a free online recipe library, shown in search results.
// They have photos, amounts, steps, and often a YouTube video, but no calories or diet labels:
// Homely works out diet and allergens from the ingredient list.
import type { Allergy, Cuisine, Recipe } from "./data/catalog";
import { singular } from "./search";

const API = "https://www.themealdb.com/api/json/v1/1";

/** How many online recipes are looked up at a time when the user asks for more. */
export const WEB_PAGE_SIZE = 10;

/** A meal as TheMealDB returns it: ingredients and measures come as strIngredient1…20 and strMeasure1…20. */
export interface MealDbMeal {
  idMeal: string;
  strMeal: string;
  strCategory?: string | null;
  strArea?: string | null;
  strInstructions?: string | null;
  strMealThumb?: string | null;
  strYoutube?: string | null;
  strSource?: string | null;
  [field: string]: string | null | undefined;
}

const AREA_CUISINE: Record<string, Cuisine> = {
  American: "American",
  Canadian: "American",
  Mexican: "Mexican",
  Italian: "Italian",
  Greek: "Mediterranean",
  Turkish: "Mediterranean",
  Moroccan: "Mediterranean",
  Tunisian: "Mediterranean",
  Egyptian: "Mediterranean",
  Spanish: "Mediterranean",
  Portuguese: "Mediterranean",
  Croatian: "Mediterranean",
  Chinese: "Asian",
  Japanese: "Asian",
  Thai: "Asian",
  Vietnamese: "Asian",
  Malaysian: "Asian",
  Filipino: "Asian",
  Indian: "Indian",
};

const CATEGORY_EMOJI: Record<string, string> = {
  Beef: "🥩",
  Chicken: "🍗",
  Dessert: "🍰",
  Lamb: "🍖",
  Pasta: "🍝",
  Pork: "🥓",
  Seafood: "🐟",
  Side: "🥗",
  Starter: "🥣",
  Vegan: "🥦",
  Vegetarian: "🥕",
  Breakfast: "🍳",
  Goat: "🍖",
};

const MEAT = ["chicken", "beef", "pork", "lamb", "bacon", "ham", "sausage", "turkey", "duck", "goat", "veal", "mince", "chorizo", "prosciutto", "salami", "pancetta", "gelatine", "lard", "suet", "kidney", "liver", "venison", "pheasant", "rabbit", "meat", "steak", "oxtail", "mutton", "brisket", "pepperoni", "gammon", "goose", "quail"];
const FISH = ["fish", "salmon", "tuna", "cod", "haddock", "anchov", "mackerel", "sardine", "trout", "tilapia", "worcestershire"];
const SHELLFISH = ["prawn", "shrimp", "crab", "lobster", "mussel", "clam", "scallop", "oyster", "squid", "octopus"];
const DAIRY = ["milk", "cheese", "butter", "cream", "yogurt", "yoghurt", "parmesan", "mozzarella", "cheddar", "feta", "ghee", "ricotta", "mascarpone", "paneer", "creme fraiche"];
const EGG = ["egg"];
const GLUTEN = ["flour", "bread", "pasta", "spaghetti", "noodle", "breadcrumb", "tortilla", "couscous", "barley", "penne", "lasagne", "macaroni", "pastry", "biscuit", "linguine", "fettuccine", "tagliatelle", "rigatoni"];
const NUTS = ["almond", "peanut", "cashew", "walnut", "pecan", "hazelnut", "pistachio", "macadamia"];
const SOY = ["soy", "tofu", "edamame", "miso"];

function mentionsAny(ingredients: string[], words: string[]): boolean {
  return ingredients.some((ingredient) => words.some((word) => ingredient.includes(word)));
}

/** Diet tags worked out from the ingredients. Only claims a diet when nothing in the list rules it out. */
export function dietTagsFor(ingredients: string[]): string[] {
  const meat = mentionsAny(ingredients, MEAT);
  const seafood = mentionsAny(ingredients, [...FISH, ...SHELLFISH]);
  if (meat) return ["omnivore"];
  if (seafood) return ["pescatarian"];
  const animalProducts = mentionsAny(ingredients, [...DAIRY, ...EGG, "honey"]);
  return animalProducts ? ["vegetarian"] : ["vegan", "vegetarian"];
}

export function allergensFor(ingredients: string[]): Allergy[] {
  const found: Allergy[] = [];
  if (mentionsAny(ingredients, DAIRY)) found.push("dairy");
  if (mentionsAny(ingredients, GLUTEN)) found.push("gluten");
  if (mentionsAny(ingredients, EGG)) found.push("eggs");
  if (mentionsAny(ingredients, NUTS)) found.push("nuts");
  if (mentionsAny(ingredients, SOY)) found.push("soy");
  if (mentionsAny(ingredients, FISH)) found.push("fish");
  if (mentionsAny(ingredients, SHELLFISH)) found.push("shellfish");
  return found;
}

/** Splits TheMealDB's instructions into steps, dropping "STEP 1" labels and numbering. */
export function stepsFrom(instructions: string): string[] {
  const lines = instructions
    .split(/\r?\n+/)
    .map((line) => line.replace(/^\s*(step\s*\d+\s*[:.)-]?|\d+\s*[.)])\s*/i, "").trim())
    .filter((line) => line.length > 2);
  if (lines.length > 1) return lines;
  // One long paragraph: split it into sentences so cooking mode has steps to move through.
  return (lines[0] ?? "").split(/(?<=[.!?])\s+(?=[A-Z])/).filter((sentence) => sentence.length > 2);
}

/** Turns a TheMealDB meal into a Homely recipe. Calories are unknown, so they're left at 0 and marked as from the web. */
export function mealToRecipe(meal: MealDbMeal): Recipe {
  const ingredients: string[] = [];
  const amounts: Record<string, string> = {};
  for (let index = 1; index <= 20; index++) {
    const name = meal[`strIngredient${index}`]?.trim().toLowerCase();
    if (!name || ingredients.includes(name)) continue;
    ingredients.push(name);
    const measure = meal[`strMeasure${index}`]?.trim();
    if (measure) amounts[name] = measure;
  }
  const area = meal.strArea?.trim() || "";
  const category = meal.strCategory?.trim() || "";
  const cuisine = AREA_CUISINE[area] ?? (category === "Breakfast" ? "Breakfast" : undefined);
  return {
    id: `w-${meal.idMeal}`,
    name: meal.strMeal.trim(),
    emoji: CATEGORY_EMOJI[category] ?? "🍽️",
    cuisine: cuisine ?? "American",
    ingredients,
    // TheMealDB lists the star ingredients first.
    mainIngredients: ingredients.slice(0, 2),
    amounts,
    tags: dietTagsFor(ingredients),
    goalTags: [],
    allergens: allergensFor(ingredients),
    calories: 0,
    time: 0,
    servings: 0,
    steps: stepsFrom(meal.strInstructions ?? ""),
    nutrition: { protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0 },
    web: {
      origin: area && area !== "Unknown" ? area : category,
      cuisineKnown: cuisine !== undefined,
      imageUrl: meal.strMealThumb || undefined,
      videoUrl: meal.strYoutube || undefined,
      sourceUrl: meal.strSource || undefined,
    },
  };
}

async function getMeals(path: string, signal?: AbortSignal): Promise<MealDbMeal[]> {
  const response = await fetch(`${API}/${path}`, { signal });
  if (!response.ok) throw new Error(`Recipe library answered ${response.status}`);
  const body = (await response.json()) as { meals: MealDbMeal[] | null | string };
  return Array.isArray(body.meals) ? body.meals : [];
}

export interface WebSearchPage {
  recipes: Recipe[];
  /** Meals that use the searched ingredient, not looked up yet. */
  moreIds: string[];
}

/** Which recipes the user can see (their diet, allergies, and filters). Load more keeps going until it finds enough of these. */
export type Shows = (recipe: Recipe) => boolean;

/** At most this many lookups per Load more, so a search with few visible matches can't fire off hundreds of requests. */
const MAX_LOOKUPS_PER_PAGE = 40;

/** How many related ingredients ("basmati rice", "jasmine rice") to search under besides the one typed. */
const MAX_RELATED_INGREDIENTS = 8;

/** Ingredient names that contain the search word but aren't that food. */
const FALSE_FRIENDS = ["egg plant", "eggplant", "rice vinegar", "rice wine", "rice krispies"];

let ingredientNames: Promise<string[]> | null = null;

/** Every ingredient name in the library, downloaded once per visit. */
function allIngredientNames(signal?: AbortSignal): Promise<string[]> {
  ingredientNames ??= getMeals("list.php?i=list", signal)
    .then((list) => list.map((entry) => entry.strIngredient ?? "").filter(Boolean) as string[])
    .catch((error: unknown) => {
      ingredientNames = null;
      throw error;
    });
  return ingredientNames;
}

/** Library ingredients for a search, the exact match first: "rice" → Rice, Basmati Rice, Jasmine Rice, Sushi Rice… */
export function relatedIngredients(names: string[], query: string): string[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean).map(singular);
  const matches = names.filter((name) => {
    const lower = name.toLowerCase();
    const nameWords = lower.split(/[^a-z]+/);
    return !FALSE_FRIENDS.some((friend) => lower.includes(friend)) && words.every((word) => nameWords.some((nameWord) => nameWord.startsWith(word)));
  });
  const exact = (name: string) => singular(name.toLowerCase()) === words.join(" ");
  return [...matches.filter(exact), ...matches.filter((name) => !exact(name))].slice(0, MAX_RELATED_INGREDIENTS);
}

/**
 * Finds online recipes for a search: dishes named after it, then dishes that use it or a related ingredient.
 * Looks up ingredient matches right away until there's a page of ones the user can see.
 */
export async function searchWebRecipes(query: string, shows: Shows, signal?: AbortSignal): Promise<WebSearchPage> {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { recipes: [], moreIds: [] };
  // TheMealDB matches "egg" better than "eggs", in names and ingredients alike.
  const singularQuery = words.map(singular).join(" ");
  const [named, names] = await Promise.all([
    getMeals(`search.php?s=${encodeURIComponent(singularQuery)}`, signal),
    allIngredientNames(signal).catch(() => [singularQuery]),
  ]);
  const ingredients = relatedIngredients(names, singularQuery);
  const byIngredient = await Promise.all(
    (ingredients.length > 0 ? ingredients : [singularQuery]).map((name) => getMeals(`filter.php?i=${encodeURIComponent(name.replace(/ /g, "_"))}`, signal)),
  );
  const seen = new Set(named.map((meal) => meal.idMeal));
  const ingredientIds: string[] = [];
  for (const meal of byIngredient.flat()) {
    if (seen.has(meal.idMeal)) continue;
    seen.add(meal.idMeal);
    ingredientIds.push(meal.idMeal);
  }
  const namedRecipes = named.map(mealToRecipe);
  const wanted = Math.max(0, WEB_PAGE_SIZE - namedRecipes.filter(shows).length);
  const firstPage = await lookUpUntil(ingredientIds, shows, wanted, signal);
  return { recipes: [...namedRecipes, ...firstPage.recipes], moreIds: firstPage.moreIds };
}

/**
 * Looks up meals found by ingredient (that search returns only names and photos), a page at a time,
 * until `wanted` of them are ones the user can see or the list runs out.
 */
export async function lookUpUntil(ids: string[], shows: Shows, wanted: number, signal?: AbortSignal): Promise<WebSearchPage> {
  const recipes: Recipe[] = [];
  let next = 0;
  while (recipes.filter(shows).length < wanted && next < ids.length && next < MAX_LOOKUPS_PER_PAGE) {
    const batch = ids.slice(next, next + WEB_PAGE_SIZE);
    next += batch.length;
    const meals = await Promise.all(batch.map((id) => getMeals(`lookup.php?i=${encodeURIComponent(id)}`, signal)));
    recipes.push(...meals.flat().map(mealToRecipe));
  }
  return { recipes, moreIds: ids.slice(next) };
}
