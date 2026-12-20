import { ALLERGIES, CUISINES, GOALS, RECIPES, type Allergy, type Cuisine, type Goal, type Recipe } from "./data/catalog";
import { isRecipePhoto } from "./recipePhotos";

/**
 * Every recipe Homely knows: the built-in ones plus those Gemini generated for
 * this user and online recipes they cooked or logged. Cooking mode, nutrition, the grocery list, and the calendar all
 * look recipes up here, so a generated recipe works everywhere a built-in one does.
 */
let generated: Recipe[] = [];

/** The store calls this whenever the saved generated recipes change. */
export function setGeneratedRecipes(recipes: Recipe[]) {
  generated = recipes;
}

/** The online recipe library kept on this device (see onlineLibrary.ts). */
let online: Recipe[] = [];

export function setOnlineRecipes(recipes: Recipe[]) {
  online = recipes;
}

/**
 * Online library dishes not already in Homely: a saved copy (cooked or favorited) wins,
 * and a dish with the same name as one of Homely's own is left out.
 */
export function onlineExtras(library: Recipe[], fromOnline: Recipe[] = online): Recipe[] {
  const ids = new Set(library.map((recipe) => recipe.id));
  const names = new Set(library.map((recipe) => recipe.name.toLowerCase()));
  return fromOnline.filter((recipe) => !ids.has(recipe.id) && !names.has(recipe.name.toLowerCase()));
}

export function allRecipes(): Recipe[] {
  const own = [...RECIPES, ...generated];
  return [...own, ...onlineExtras(own)];
}

export function findRecipe(id: string): Recipe | undefined {
  return RECIPES.find((recipe) => recipe.id === id) ?? generated.find((recipe) => recipe.id === id) ?? online.find((recipe) => recipe.id === id);
}

/** Generated recipe IDs start with "g-" so they never collide with built-in ones ("r1"…). */
export function isGenerated(recipe: Recipe): boolean {
  return recipe.id.startsWith("g-");
}

/** Recipes the user typed in themselves start with "u-". */
export function isOwnRecipe(recipe: Recipe): boolean {
  return recipe.id.startsWith("u-");
}

const DIET_TAGS = ["omnivore", "vegetarian", "vegan", "pescatarian", "keto", "paleo"];

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return typeof value === "object" && value !== null && Object.values(value).every((entry) => typeof entry === "string");
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isWebInfo(value: unknown): boolean {
  if (value === undefined) return true;
  const web = value as Record<string, unknown> | null;
  return typeof web === "object" && web !== null && typeof web.origin === "string" && typeof web.cuisineKnown === "boolean";
}

/** Checks a saved generated (or online) recipe is complete before the app relies on it. */
export function readGeneratedRecipe(value: unknown): Recipe | null {
  if (typeof value !== "object" || value === null) return null;
  const recipe = value as Record<string, unknown>;
  const nutrition = recipe.nutrition as Record<string, unknown> | undefined;
  const valid =
    typeof recipe.id === "string" &&
    ["g-", "w-", "u-"].some((prefix) => (recipe.id as string).startsWith(prefix)) &&
    isWebInfo(recipe.web) &&
    (recipe.photo === undefined || isRecipePhoto(recipe.photo)) &&
    typeof recipe.name === "string" &&
    typeof recipe.emoji === "string" &&
    CUISINES.includes(recipe.cuisine as Cuisine) &&
    isStringList(recipe.ingredients) &&
    recipe.ingredients.length > 0 &&
    (recipe.mainIngredients === undefined || isStringList(recipe.mainIngredients)) &&
    (recipe.amounts === undefined || isStringRecord(recipe.amounts)) &&
    isStringList(recipe.tags) &&
    recipe.tags.every((tag) => DIET_TAGS.includes(tag)) &&
    isStringList(recipe.goalTags) &&
    recipe.goalTags.every((goal) => GOALS.includes(goal as Goal)) &&
    isStringList(recipe.allergens) &&
    recipe.allergens.every((allergen) => ALLERGIES.includes(allergen as Allergy)) &&
    isNumber(recipe.calories) &&
    isNumber(recipe.time) &&
    isNumber(recipe.servings) &&
    recipe.servings >= 1 &&
    isStringList(recipe.steps) &&
    recipe.steps.length > 0 &&
    typeof nutrition === "object" &&
    nutrition !== null &&
    ["protein", "carbs", "fat", "fiber", "sugar"].every((key) => isNumber(nutrition[key]));
  return valid ? (value as Recipe) : null;
}
