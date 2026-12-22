import { z } from "zod";
import { errorResponse, generateJson, jsonResponse, readApiKey, TaskError } from "./_gemini.js";
import { withDailyLimit } from "./_usage.js";

// Vercel serverless function: POST /api/recipes
// Body: GenerateRequest (below). Returns: { recipes: GeneratedRecipe[] } or { error }

// Keep in sync with src/data/catalog.ts (a test checks this).
export const CUISINES = ["American", "Mexican", "Italian", "Mediterranean", "Asian", "Indian", "Breakfast"] as const;
export const DIETS = ["Omnivore", "Vegetarian", "Vegan", "Pescatarian", "Keto", "Paleo"] as const;
export const ALLERGIES = ["dairy", "gluten", "eggs", "nuts", "soy", "fish", "shellfish"] as const;
const DIET_TAGS = ["omnivore", "vegetarian", "vegan", "pescatarian", "keto", "paleo"] as const;

const RECIPES_PER_REQUEST = 4;
// A model that answers writes four recipes in about 15 seconds; one still going at 25 is usually stuck.
const PER_MODEL_TIMEOUT_MS = 25_000;

const GeneratedSchema = z.object({
  recipes: z.array(
    z.object({
      name: z.string(),
      emoji: z.string(),
      cuisine: z.enum(CUISINES),
      ingredients: z.array(z.string()),
      mainIngredients: z.array(z.string()),
      amounts: z.array(z.object({ ingredient: z.string(), amount: z.string() })),
      dietTags: z.array(z.enum(DIET_TAGS)),
      allergens: z.array(z.enum(ALLERGIES)),
      servings: z.number(),
      minutes: z.number(),
      steps: z.array(z.string()),
      proteinGrams: z.number(),
      carbsGrams: z.number(),
      fatGrams: z.number(),
      fiberGrams: z.number(),
      sugarGrams: z.number(),
      fitsGoal: z.boolean(),
    }),
  ),
});

type RawRecipe = z.infer<typeof GeneratedSchema>["recipes"][number];

/** What the app sends: the search, filters, the fridge, and the user's diet. */
export interface GenerateRequest {
  query: string;
  cuisine: (typeof CUISINES)[number] | null;
  maxMinutes: number | null;
  maxCalories: number | null;
  fridge: string[];
  diet: (typeof DIETS)[number];
  allergies: (typeof ALLERGIES)[number][];
  goal: string;
  favoriteFoods: string[];
  /** Names already shown, so "Generate more" doesn't repeat them. */
  avoidNames: string[];
}

/** A recipe as the app stores it (the app adds the id). */
export interface GeneratedRecipe {
  name: string;
  emoji: string;
  cuisine: (typeof CUISINES)[number];
  ingredients: string[];
  mainIngredients: string[];
  amounts: Record<string, string>;
  tags: string[];
  goalTags: string[];
  allergens: (typeof ALLERGIES)[number][];
  calories: number;
  time: number;
  servings: number;
  steps: string[];
  nutrition: { protein: number; carbs: number; fat: number; fiber: number; sugar: number };
}

const DIET_REQUIRES: Record<GenerateRequest["diet"], (typeof DIET_TAGS)[number][]> = {
  Omnivore: [],
  Vegetarian: ["vegetarian", "vegan"],
  Vegan: ["vegan"],
  Pescatarian: ["pescatarian", "vegetarian", "vegan"],
  Keto: ["keto"],
  Paleo: ["paleo"],
};

function shortStrings(value: unknown, maxItems: number, maxLength: number): string[] | null {
  if (!Array.isArray(value) || value.length > maxItems) return null;
  if (!value.every((entry) => typeof entry === "string" && entry.trim().length > 0 && entry.length <= maxLength)) return null;
  return value.map((entry: string) => entry.trim());
}

function optionalNumber(value: unknown, min: number, max: number): number | null | undefined {
  if (value === null || value === undefined) return null;
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : undefined;
}

/** Checks the request body; returns the request, or an error message. */
export function readGenerateRequest(body: unknown): GenerateRequest | string {
  if (typeof body !== "object" || body === null) return "Request body must be JSON.";
  const raw = body as Record<string, unknown>;
  const query = typeof raw.query === "string" ? raw.query.trim() : "";
  if (query.length > 80) return "That search is too long. Try something shorter.";
  const cuisine = raw.cuisine === null || raw.cuisine === undefined ? null : CUISINES.find((option) => option === raw.cuisine);
  if (cuisine === undefined) return "Unknown cuisine.";
  const maxMinutes = optionalNumber(raw.maxMinutes, 5, 240);
  const maxCalories = optionalNumber(raw.maxCalories, 100, 2000);
  if (maxMinutes === undefined || maxCalories === undefined) return "Filters are out of range.";
  const fridge = shortStrings(raw.fridge ?? [], 120, 60);
  const favoriteFoods = shortStrings(raw.favoriteFoods ?? [], 20, 40);
  const avoidNames = shortStrings(raw.avoidNames ?? [], 80, 80);
  if (!fridge || !favoriteFoods || !avoidNames) return "Request lists are malformed.";
  const diet = DIETS.find((option) => option === raw.diet);
  if (!diet) return "Unknown diet.";
  const allergies = shortStrings(raw.allergies ?? [], ALLERGIES.length, 20);
  if (!allergies || !allergies.every((allergy) => (ALLERGIES as readonly string[]).includes(allergy))) return "Unknown allergy.";
  const goal = typeof raw.goal === "string" && raw.goal.length <= 200 ? raw.goal : "Eat Healthier";
  return { query, cuisine, maxMinutes, maxCalories, fridge, diet, allergies: allergies as GenerateRequest["allergies"], goal, favoriteFoods, avoidNames };
}

function buildPrompt(request: GenerateRequest): string {
  const lines = [
    `Create ${RECIPES_PER_REQUEST} home-cooking recipes for a meal-planning app.`,
    request.query ? `What the user searched for: "${request.query}". Every recipe must clearly match this search.` : "The user wants ideas for what to cook.",
    request.fridge.length > 0
      ? `In their fridge and pantry: ${request.fridge.join(", ")}. Build each recipe mostly from these, adding only a few common extras.`
      : "Their fridge is empty, so use common, affordable ingredients.",
    `Diet: ${request.diet}.${DIET_REQUIRES[request.diet].length ? ` Every recipe must be ${request.diet.toLowerCase()} and its dietTags must include "${DIET_REQUIRES[request.diet][0]}".` : ""}`,
    request.allergies.length > 0 ? `They must avoid: ${request.allergies.join(", ")}. No recipe may contain these.` : "",
    request.cuisine ? `Cuisine: ${request.cuisine} only.` : "Vary the cuisines.",
    request.maxMinutes ? `Each must take at most ${request.maxMinutes} minutes in total.` : "",
    request.maxCalories ? `Each serving must be at most ${request.maxCalories} kcal.` : "",
    request.favoriteFoods.length > 0 ? `Foods they love (use where it fits): ${request.favoriteFoods.join(", ")}.` : "",
    `Their goals: ${request.goal}. Set fitsGoal to true when a recipe suits them.`,
    request.avoidNames.length > 0 ? `Do not repeat these recipes they've already seen: ${request.avoidNames.join("; ")}.` : "",
    "",
    "Rules for each recipe:",
    "- name: short and appetizing. emoji: one food emoji.",
    '- ingredients: 3 to 9 simple, lowercase, generic names without amounts, matching fridge names where possible ("chicken breast", "rice", "garlic").',
    "- mainIngredients: the 1 to 3 ingredients the dish is built around, copied exactly from ingredients (shakshuka: \"eggs\", \"tomato\").",
    '- amounts: one per ingredient, for the whole recipe, short and in common kitchen units ("1 cup", "2 cloves", "200 g", "1 can (15 oz)").',
    "- steps: 4 to 7 clear steps. Any step that takes time must say how long, like \"about 10 minutes\".",
    "- dietTags: every diet it fits (omnivore, vegetarian, vegan, pescatarian, keto, paleo). allergens: every allergen it contains.",
    "- servings and minutes: realistic numbers. Nutrition per serving in grams: proteinGrams, carbsGrams, fatGrams, fiberGrams, sugarGrams.",
  ];
  return lines.filter((line) => line !== "").join("\n");
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Cleans up Gemini's recipes and drops any that break the user's diet, allergies, or filters. */
export function normalizeRecipes(raw: RawRecipe[], request: GenerateRequest): GeneratedRecipe[] {
  const seen = new Set(request.avoidNames.map((name) => name.toLowerCase()));
  const required = DIET_REQUIRES[request.diet];
  const results: GeneratedRecipe[] = [];
  for (const recipe of raw) {
    const name = recipe.name.trim().slice(0, 60);
    const ingredients = [...new Set(recipe.ingredients.map((ingredient) => ingredient.trim().toLowerCase()).filter(Boolean))].slice(0, 12);
    const steps = recipe.steps.map((step) => step.trim()).filter(Boolean).slice(0, 10);
    // Only keep main ingredients that really are in the recipe; fall back to the first one.
    const mainIngredients = recipe.mainIngredients.map((ingredient) => ingredient.trim().toLowerCase()).filter((ingredient) => ingredients.includes(ingredient)).slice(0, 3);
    const amounts: Record<string, string> = {};
    for (const { ingredient, amount } of recipe.amounts) {
      const key = ingredient.trim().toLowerCase();
      if (ingredients.includes(key) && amount.trim()) amounts[key] = amount.trim().slice(0, 40);
    }
    if (!name || seen.has(name.toLowerCase()) || ingredients.length < 2 || steps.length < 2) continue;
    if (required.length > 0 && !recipe.dietTags.some((tag) => required.includes(tag))) continue;
    if (recipe.allergens.some((allergen) => request.allergies.includes(allergen))) continue;
    if (request.cuisine && recipe.cuisine !== request.cuisine) continue;
    const nutrition = {
      protein: Math.round(clamp(recipe.proteinGrams, 0, 200)),
      carbs: Math.round(clamp(recipe.carbsGrams, 0, 300)),
      fat: Math.round(clamp(recipe.fatGrams, 0, 150)),
      fiber: Math.round(clamp(recipe.fiberGrams, 0, 80)),
      sugar: Math.round(clamp(recipe.sugarGrams, 0, 150)),
    };
    // Calories always agree with the macros (4 kcal/g protein and carbs, 9 kcal/g fat).
    const calories = Math.round(nutrition.protein * 4 + nutrition.carbs * 4 + nutrition.fat * 9);
    const time = Math.round(clamp(recipe.minutes, 5, 240));
    if (calories < 50) continue;
    if (request.maxMinutes && time > request.maxMinutes) continue;
    if (request.maxCalories && calories > request.maxCalories * 1.05) continue;
    seen.add(name.toLowerCase());
    results.push({
      name,
      emoji: [...recipe.emoji.trim()].slice(0, 2).join("") || "🍽️",
      cuisine: recipe.cuisine,
      ingredients,
      mainIngredients: mainIngredients.length > 0 ? mainIngredients : ingredients.slice(0, 1),
      amounts,
      tags: [...new Set(recipe.dietTags)],
      goalTags: recipe.fitsGoal ? [request.goal] : [],
      allergens: [...new Set(recipe.allergens)],
      calories,
      time,
      servings: Math.round(clamp(recipe.servings, 1, 12)),
      steps,
      nutrition,
    });
  }
  return results.slice(0, RECIPES_PER_REQUEST);
}

export async function POST(request: Request): Promise<Response> {
  const apiKey = readApiKey();
  if (!apiKey) return jsonResponse({ error: "The server is missing its GEMINI_API_KEY." }, 500);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Request body must be JSON." }, 400);
  }
  const generateRequest = readGenerateRequest(body);
  if (typeof generateRequest === "string") return jsonResponse({ error: generateRequest }, 400);

  try {
    const answer = await withDailyLimit(request, "recipes", async () => {
      const result = await generateJson({
        apiKey,
        contents: buildPrompt(generateRequest),
        schema: GeneratedSchema,
        timeoutMs: PER_MODEL_TIMEOUT_MS,
        unreadableMessage: "Homely's AI sent back recipes it couldn't read. Try again.",
        label: "Recipes",
      });
      const recipes = normalizeRecipes(result.recipes, generateRequest);
      if (recipes.length === 0) {
        throw new TaskError("Couldn't come up with recipes that fit all your filters. Try loosening one.", 422);
      }
      return { recipes };
    });
    return jsonResponse(answer);
  } catch (error) {
    return errorResponse(error, "Recipes", "Something went wrong while creating recipes.");
  }
}
