import { z } from "zod";
import { errorResponse, generateJson, jsonResponse, readApiKey } from "./_gemini.js";
import { withDailyLimit } from "./_usage.js";

// Vercel serverless function: POST /api/meal-plan
// Body: MealPlanRequest (below). Returns: { meals: AiPlannedMeal[] } or { error }
// Gemini fills the empty meals of a week from the person's recipes, using up food before it expires
// and remembering that each meal cooked leaves less in the fridge for the days after.

const PER_MODEL_TIMEOUT_MS = 20_000;
export const MAX_PLAN_CANDIDATES = 60;
const MAX_FRIDGE_ITEMS = 80;
const MAX_SLOTS = 28;
const SLOTS = ["breakfast", "lunch", "dinner", "snack"] as const;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const PlanSchema = z.object({
  meals: z.array(z.object({ date: z.string(), slot: z.string(), id: z.string(), reason: z.string() })),
});

export interface PlanCandidate {
  id: string;
  name: string;
  /** Which meals it suits, like ["breakfast"], as Homely guesses. */
  suits: string[];
  ingredients: string[];
  calories: number;
}

export interface PlanFridgeItem {
  name: string;
  /** "3 count", "About 1.5 kg left". */
  amount: string;
  /** Days until it expires; negative if it already has. */
  daysLeft: number;
}

export interface PlanSlot {
  date: string;
  slot: (typeof SLOTS)[number];
}

export interface MealPlanRequest {
  /** The meals to fill. */
  slots: PlanSlot[];
  /** Meals already planned this week (they stay), as "date slot: name". */
  planned: string[];
  fridge: PlanFridgeItem[];
  candidates: PlanCandidate[];
  diet: string;
  goals: string;
  calorieGoal: number;
  favoriteFoods: string[];
}

export interface AiPlannedMeal extends PlanSlot {
  id: string;
  reason: string;
}

function isShortString(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length <= maxLength;
}

function shortStrings(value: unknown, maxItems: number, maxLength: number): string[] | null {
  if (!Array.isArray(value) || value.length > maxItems) return null;
  return value.every((entry) => isShortString(entry, maxLength)) ? (value as string[]) : null;
}

function isSlot(value: unknown): value is PlanSlot["slot"] {
  return SLOTS.includes(value as PlanSlot["slot"]);
}

function readSlot(value: unknown): PlanSlot | null {
  const raw = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  return typeof raw.date === "string" && DATE_PATTERN.test(raw.date) && isSlot(raw.slot) ? { date: raw.date, slot: raw.slot } : null;
}

function readCandidate(value: unknown): PlanCandidate | null {
  const raw = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  const suits = shortStrings(raw.suits, 4, 20);
  const ingredients = shortStrings(raw.ingredients, 30, 60);
  if (!isShortString(raw.id, 60) || !raw.id || !isShortString(raw.name, 100) || !suits || !ingredients) return null;
  const calories = typeof raw.calories === "number" && Number.isFinite(raw.calories) ? Math.max(0, Math.round(raw.calories)) : 0;
  return { id: raw.id, name: raw.name, suits, ingredients, calories };
}

function readFridgeItem(value: unknown): PlanFridgeItem | null {
  const raw = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  if (!isShortString(raw.name, 80) || !raw.name || !isShortString(raw.amount, 40) || typeof raw.daysLeft !== "number" || !Number.isFinite(raw.daysLeft)) return null;
  return { name: raw.name, amount: raw.amount, daysLeft: Math.round(raw.daysLeft) };
}

/** Checks the request body; returns the request, or an error message. */
export function readMealPlanRequest(body: unknown): MealPlanRequest | string {
  if (typeof body !== "object" || body === null) return "Request body must be JSON.";
  const raw = body as Record<string, unknown>;
  if (!Array.isArray(raw.slots) || raw.slots.length === 0 || raw.slots.length > MAX_SLOTS) return `Send 1 to ${MAX_SLOTS} meals to plan.`;
  const slots = raw.slots.map(readSlot);
  if (slots.some((slot) => slot === null)) return "A meal to plan is malformed.";
  if (!Array.isArray(raw.candidates) || raw.candidates.length === 0 || raw.candidates.length > MAX_PLAN_CANDIDATES) {
    return `Send 1 to ${MAX_PLAN_CANDIDATES} recipes to choose from.`;
  }
  const candidates = raw.candidates.map(readCandidate);
  if (candidates.some((candidate) => candidate === null)) return "A recipe to choose from is malformed.";
  const fridgeList = Array.isArray(raw.fridge) ? raw.fridge.slice(0, MAX_FRIDGE_ITEMS).map(readFridgeItem) : [];
  const planned = shortStrings(raw.planned, 40, 140) ?? [];
  const calorieGoal = typeof raw.calorieGoal === "number" && raw.calorieGoal >= 800 && raw.calorieGoal <= 6000 ? Math.round(raw.calorieGoal) : 2200;
  return {
    slots: slots as PlanSlot[],
    planned,
    fridge: fridgeList.filter((item): item is PlanFridgeItem => item !== null),
    candidates: candidates as PlanCandidate[],
    diet: isShortString(raw.diet, 30) ? raw.diet : "",
    goals: isShortString(raw.goals, 200) ? raw.goals : "",
    calorieGoal,
    favoriteFoods: shortStrings(raw.favoriteFoods, 30, 40) ?? [],
  };
}

function weekday(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
}

function buildPrompt(request: MealPlanRequest): string {
  return [
    "Plan meals for a person using a fridge and recipe app. Only use their recipes, listed below.",
    request.diet ? `Diet: ${request.diet}.` : "",
    request.goals ? `Goals: ${request.goals}. Daily calorie goal: about ${request.calorieGoal} kcal.` : `Daily calorie goal: about ${request.calorieGoal} kcal.`,
    request.favoriteFoods.length > 0 ? `Foods they love: ${request.favoriteFoods.join(", ")}.` : "",
    "",
    "What's in their fridge now (name | amount | days until it expires):",
    ...(request.fridge.length > 0 ? request.fridge.map((item) => `${item.name} | ${item.amount} | ${item.daysLeft}`) : ["(nothing)"]),
    "",
    request.planned.length > 0 ? "Meals already planned (keep them, and count what they use up):" : "",
    ...request.planned,
    "",
    "Recipes they can choose from (id | name | suits | kcal per serving | ingredients):",
    ...request.candidates.map((recipe) => `${recipe.id} | ${recipe.name} | ${recipe.suits.join("/")} | ${recipe.calories || "?"} | ${recipe.ingredients.join(", ")}`),
    "",
    "Fill exactly these meals, one recipe each:",
    ...request.slots.map((slot) => `${slot.date} (${weekday(slot.date)}) ${slot.slot}`),
    "",
    "Rules:",
    "- Each meal cooked uses up its ingredients, so later days have less. Don't plan more of a food than the fridge holds across the week; once it runs out, choose recipes that don't need it, or accept a missing ingredient they can buy.",
    "- Use food that expires soonest in the earliest meals, before it goes off.",
    "- Breakfast gets breakfast dishes, snacks get small dishes, lunch and dinner get main meals.",
    "- Vary the week: avoid the same recipe twice in a row and more than twice in the week.",
    "- Keep each day's calories near their goal where you can.",
    "- Only use ids from the list. reason: at most 8 words, to the person, no ending period, such as \"Uses spinach before it expires\".",
  ]
    .filter((line, index, lines) => line !== "" || lines[index - 1] !== "")
    .join("\n");
}

/** Keeps one meal per requested slot, from recipes that were offered, with a tidy reason. */
export function cleanPlan(raw: z.infer<typeof PlanSchema>, request: Pick<MealPlanRequest, "slots" | "candidates">): AiPlannedMeal[] {
  const wanted = new Set(request.slots.map((slot) => `${slot.date}|${slot.slot}`));
  const ids = new Set(request.candidates.map((candidate) => candidate.id));
  const filled = new Set<string>();
  return raw.meals.flatMap((meal): AiPlannedMeal[] => {
    const key = `${meal.date}|${meal.slot}`;
    if (!wanted.has(key) || filled.has(key) || !ids.has(meal.id) || !isSlot(meal.slot)) return [];
    filled.add(key);
    const reason = meal.reason.trim().replace(/\.$/, "").slice(0, 80);
    return [{ date: meal.date, slot: meal.slot, id: meal.id, reason: reason.charAt(0).toUpperCase() + reason.slice(1) }];
  });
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
  const planRequest = readMealPlanRequest(body);
  if (typeof planRequest === "string") return jsonResponse({ error: planRequest }, 400);

  try {
    const answer = await withDailyLimit(request, "meal-plan", async () => {
      const raw = await generateJson({
        apiKey,
        contents: buildPrompt(planRequest),
        schema: PlanSchema,
        timeoutMs: PER_MODEL_TIMEOUT_MS,
        unreadableMessage: "Homely's AI sent back a plan it couldn't read.",
        label: "Meal plan",
      });
      return { meals: cleanPlan(raw, planRequest) };
    });
    return jsonResponse(answer);
  } catch (error) {
    return errorResponse(error, "Meal plan", "Something went wrong while planning your week.");
  }
}
