import { z } from "zod";
import { errorResponse, generateJson, jsonResponse, readApiKey, TaskError } from "./_gemini.js";
import { withDailyLimit } from "./_usage.js";

// Vercel serverless function: POST /api/nutrition
// Body: EstimateRequest (below). Returns: NutritionEstimate or { error }
// Online recipes come without calories, servings, or cooking time; Gemini estimates them from the ingredients.

const PER_MODEL_TIMEOUT_MS = 20_000;

const EstimateSchema = z.object({
  servings: z.number(),
  minutes: z.number(),
  proteinGrams: z.number(),
  carbsGrams: z.number(),
  fatGrams: z.number(),
  fiberGrams: z.number(),
  sugarGrams: z.number(),
});

type RawEstimate = z.infer<typeof EstimateSchema>;

export interface EstimateRequest {
  name: string;
  ingredients: { ingredient: string; amount: string }[];
  steps: string[];
}

/** Per serving, like Homely's own recipes. */
export interface NutritionEstimate {
  servings: number;
  minutes: number;
  calories: number;
  nutrition: { protein: number; carbs: number; fat: number; fiber: number; sugar: number };
}

function isShortString(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length <= maxLength;
}

/** Checks the request body; returns the request, or an error message. */
export function readEstimateRequest(body: unknown): EstimateRequest | string {
  if (typeof body !== "object" || body === null) return "Request body must be JSON.";
  const raw = body as Record<string, unknown>;
  const name = isShortString(raw.name, 100) ? raw.name.trim() : "";
  if (!name) return "The recipe needs a name.";
  const ingredients = raw.ingredients;
  if (!Array.isArray(ingredients) || ingredients.length === 0 || ingredients.length > 25) return "The recipe needs 1 to 25 ingredients.";
  const validIngredients = ingredients.every((entry) => {
    const { ingredient, amount } = (entry ?? {}) as Record<string, unknown>;
    return isShortString(ingredient, 60) && ingredient.trim().length > 0 && isShortString(amount, 60);
  });
  if (!validIngredients) return "Ingredients are malformed.";
  const steps = raw.steps;
  if (!Array.isArray(steps) || steps.length > 40 || !steps.every((step) => isShortString(step, 1500))) return "Steps are malformed.";
  return { name, ingredients: ingredients as EstimateRequest["ingredients"], steps: steps as string[] };
}

function buildPrompt(request: EstimateRequest): string {
  return [
    `Estimate nutrition for this recipe, "${request.name}", for a meal-tracking app.`,
    "Ingredients and amounts for the whole recipe:",
    ...request.ingredients.map(({ ingredient, amount }) => `- ${amount.trim() || "some"} ${ingredient.trim()}`),
    "Steps:",
    ...request.steps.map((step, index) => `${index + 1}. ${step}`),
    "",
    "servings: how many people the whole recipe realistically feeds.",
    "minutes: total time to make it, including prep.",
    "proteinGrams, carbsGrams, fatGrams, fiberGrams, sugarGrams: per serving.",
  ].join("\n");
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function normalizeEstimate(raw: RawEstimate): NutritionEstimate | null {
  const nutrition = {
    protein: Math.round(clamp(raw.proteinGrams, 0, 200)),
    carbs: Math.round(clamp(raw.carbsGrams, 0, 300)),
    fat: Math.round(clamp(raw.fatGrams, 0, 150)),
    fiber: Math.round(clamp(raw.fiberGrams, 0, 80)),
    sugar: Math.round(clamp(raw.sugarGrams, 0, 200)),
  };
  // Calories always agree with the macros (4 kcal/g protein and carbs, 9 kcal/g fat).
  const calories = Math.round(nutrition.protein * 4 + nutrition.carbs * 4 + nutrition.fat * 9);
  if (calories < 20) return null;
  return { servings: Math.round(clamp(raw.servings, 1, 12)), minutes: Math.round(clamp(raw.minutes, 5, 600)), calories, nutrition };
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
  const estimateRequest = readEstimateRequest(body);
  if (typeof estimateRequest === "string") return jsonResponse({ error: estimateRequest }, 400);

  try {
    const answer = await withDailyLimit(request, "nutrition", async () => {
      const raw = await generateJson({
        apiKey,
        contents: buildPrompt(estimateRequest),
        schema: EstimateSchema,
        timeoutMs: PER_MODEL_TIMEOUT_MS,
        unreadableMessage: "Homely's AI sent back an estimate it couldn't read.",
        label: "Nutrition",
      });
      const estimate = normalizeEstimate(raw);
      if (!estimate) throw new TaskError("Couldn't estimate this recipe's calories.", 422);
      return estimate;
    });
    return jsonResponse(answer);
  } catch (error) {
    return errorResponse(error, "Nutrition", "Something went wrong while estimating calories.");
  }
}
