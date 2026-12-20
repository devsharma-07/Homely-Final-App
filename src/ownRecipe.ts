// Recipes the user types in themselves ("Import my own recipe" → "Type it in").
import { CUISINES, type Cuisine, type Recipe } from "./data/catalog";
import { newId } from "./newId";
import { estimateFromTable } from "./webNutrition";
import { allergensFor, dietTagsFor } from "./webRecipes";

export interface OwnRecipeForm {
  name: string;
  cuisine: Cuisine;
  servings: string;
  minutes: string;
  /** Per serving; left blank to have Homely estimate it from the ingredients. */
  calories: string;
  /** One ingredient per line, amount first: "2 cups rice". */
  ingredients: string;
  /** One step per line. */
  steps: string;
}

export const EMPTY_OWN_RECIPE: OwnRecipeForm = { name: "", cuisine: CUISINES[0], servings: "2", minutes: "30", calories: "", ingredients: "", steps: "" };

export type OwnRecipeErrors = Partial<Record<keyof OwnRecipeForm, string>>;

const UNITS = "kg|g|grams?|ml|l|litres?|liters?|tbsp|tablespoons?|tsp|teaspoons?|cups?|oz|ounces?|lbs?|pounds?|cloves?|cans?|tins?|slices?|pinch(?:es)?|handfuls?|pieces?|bunch(?:es)?|sticks?";
const AMOUNT_FIRST = new RegExp(`^((?:\\d+\\s+)?\\d+(?:[./]\\d+)?|[½⅓⅔¼¾⅛])\\s*((?:${UNITS})\\b\\.?)?\\s*(?:of\\s+)?(.+)$`, "i");

/**
 * "2 cups rice" → rice, "2 cups"; "salt" → salt with no amount. Notes after a comma or in brackets stay with the amount,
 * so "4 oz ciabatta (stale), cut into cubes" is the ingredient "ciabatta" and the amount "4 oz, cut into cubes (stale)".
 */
export function parseIngredientLine(line: string): { name: string; amount: string } {
  const text = line.trim().replace(/^[-•*]\s*/, "");
  const match = AMOUNT_FIRST.exec(text);
  const quantity = match ? [match[1], match[2]].filter(Boolean).join(" ").replace(/\.$/, "") : "";
  const rest = match ? match[3] : text;
  const brackets = [...rest.matchAll(/\(([^)]*)\)/g)].map((found) => `(${found[1].trim()})`);
  const [main, ...notes] = rest.replace(/\s*\([^)]*\)/g, "").split(",");
  const amount = [[quantity, ...notes.map((note) => note.trim())].filter(Boolean).join(", "), ...brackets].filter(Boolean).join(" ");
  return { name: main.trim().toLowerCase() || text.toLowerCase(), amount };
}

function lines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function wholeNumber(text: string, min: number, max: number): number | null {
  const value = Number(text.trim());
  return text.trim() !== "" && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

/** Checks the form and builds the recipe, or says what to fix. */
export function buildOwnRecipe(form: OwnRecipeForm, id: string = `u-${newId()}`): { recipe: Recipe } | { errors: OwnRecipeErrors } {
  const errors: OwnRecipeErrors = {};
  const name = form.name.trim().slice(0, 60);
  if (!name) errors.name = "Give your recipe a name.";
  const servings = wholeNumber(form.servings, 1, 20);
  if (servings === null) errors.servings = "Enter a whole number from 1 to 20.";
  const minutes = wholeNumber(form.minutes, 1, 600);
  if (minutes === null) errors.minutes = "Enter the minutes it takes, from 1 to 600.";
  const typedCalories = form.calories.trim() === "" ? null : wholeNumber(form.calories, 20, 3000);
  if (form.calories.trim() !== "" && typedCalories === null) errors.calories = "Enter calories from 20 to 3000, or leave it blank.";
  const parsed = lines(form.ingredients).map(parseIngredientLine).filter((ingredient) => ingredient.name);
  if (parsed.length === 0) errors.ingredients = "Add at least one ingredient, one per line.";
  const steps = lines(form.steps).map((step) => step.replace(/^\d+[.)]\s*/, ""));
  if (steps.length === 0) errors.steps = "Add at least one step, one per line.";
  if (Object.keys(errors).length > 0 || servings === null || minutes === null) return { errors };

  const ingredients = [...new Set(parsed.map((ingredient) => ingredient.name))];
  const amounts = Object.fromEntries(parsed.filter((ingredient) => ingredient.amount).map((ingredient) => [ingredient.name, ingredient.amount]));
  const recipe: Recipe = {
    id,
    name,
    emoji: "📝",
    cuisine: form.cuisine,
    ingredients,
    mainIngredients: ingredients.slice(0, 2),
    amounts,
    tags: dietTagsFor(ingredients),
    goalTags: [],
    allergens: allergensFor(ingredients),
    calories: 0,
    time: minutes,
    servings,
    steps,
    nutrition: { protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0 },
  };
  // Calories typed in win; macros (and calories, if left blank) come from Homely's ingredient table.
  const estimate = estimateFromTable(recipe, servings);
  return { recipe: { ...recipe, calories: typedCalories ?? estimate?.calories ?? 0, nutrition: estimate?.nutrition ?? recipe.nutrition } };
}
