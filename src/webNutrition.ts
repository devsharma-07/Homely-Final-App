// Calories for online recipes, which come without them. Homely's AI estimates them when a recipe
// is opened; if it can't (offline, or out of estimates today), a built-in table of common
// ingredients gives a rough number instead, so a logged meal always counts toward the day.
import type { NutritionEstimate } from "../api/nutrition";
import type { Nutrition, Recipe } from "./data/catalog";
import { recordEstimate } from "./scanLimit";
import { hasWordStarting } from "./search";

export type { NutritionEstimate };

/** Online recipes don't say how many they serve; most are written for about 4. */
export const ASSUMED_SERVINGS = 4;

/** Per 100 g: kcal, protein, carbs, fat, fiber, sugar. */
type Per100g = [number, number, number, number, number, number];

interface Food {
  /** Words an ingredient name might contain ("chicken" matches "chicken thighs"). */
  words: string[];
  per100g: Per100g;
  /** Grams in one, for amounts like "2 onions" or "4 eggs". */
  each?: number;
}

const FOODS: Food[] = [
  // The first food with a word the ingredient starts with wins, so specific names come before general ones.
  // Near zero, listed first so "chicken stock" isn't counted as chicken.
  { words: ["stock", "broth", "water", "salt", "vinegar", "baking powder", "baking soda", "bicarbonate", "yeast", "food colouring", "vanilla"], per100g: [10, 1, 1, 0, 0, 0] },
  { words: ["coconut milk", "coconut cream"], per100g: [200, 2, 3, 21, 0, 3] },
  { words: ["peanut butter"], per100g: [590, 25, 20, 50, 6, 9] },
  { words: ["green bean", "runner bean"], per100g: [31, 2, 7, 0, 3, 3] },
  { words: ["chickpea", "lentil", "kidney bean", "black bean", "beans", "butter bean", "cannellini"], per100g: [130, 8, 20, 1, 7, 1] },
  { words: ["soy sauce", "fish sauce", "worcestershire"], per100g: [60, 8, 6, 0, 0, 1] },
  { words: ["tomato puree", "tomato paste", "passata", "chopped tomatoes", "tinned tomatoes", "canned tomatoes"], per100g: [40, 2, 7, 0, 2, 5] },
  { words: ["oil", "lard", "ghee", "dripping"], per100g: [884, 0, 0, 100, 0, 0] },
  { words: ["butter", "margarine"], per100g: [717, 1, 0, 81, 0, 0] },
  { words: ["double cream", "heavy cream", "whipping cream"], per100g: [400, 2, 3, 42, 0, 3] },
  { words: ["sour cream", "creme fraiche", "single cream", "cream"], per100g: [200, 3, 4, 19, 0, 3] },
  { words: ["cheese", "parmesan", "cheddar", "mozzarella", "feta", "gruyere", "ricotta", "mascarpone", "paneer"], per100g: [380, 24, 2, 30, 0, 1] },
  { words: ["yogurt", "yoghurt"], per100g: [80, 6, 6, 4, 0, 5] },
  { words: ["milk"], per100g: [55, 3, 5, 2, 0, 5] },
  { words: ["chicken breast"], per100g: [165, 31, 0, 4, 0, 0], each: 170 },
  { words: ["chicken thigh", "chicken leg", "chicken drumstick", "chicken wing"], per100g: [210, 26, 0, 11, 0, 0], each: 120 },
  { words: ["chicken", "turkey"], per100g: [190, 27, 0, 9, 0, 0], each: 1400 },
  { words: ["bacon", "pancetta", "chorizo", "sausage", "salami", "pepperoni"], per100g: [400, 20, 2, 35, 0, 1], each: 60 },
  { words: ["mince", "minced", "ground beef"], per100g: [250, 26, 0, 17, 0, 0] },
  { words: ["beef", "steak", "lamb", "mutton", "pork", "veal", "goat", "brisket", "oxtail", "ham"], per100g: [230, 26, 0, 14, 0, 0], each: 200 },
  { words: ["salmon", "mackerel", "trout", "sardine"], per100g: [200, 21, 0, 13, 0, 0], each: 150 },
  { words: ["prawn", "shrimp", "crab", "lobster", "mussel", "clam", "scallop", "squid"], per100g: [90, 19, 1, 1, 0, 0], each: 15 },
  { words: ["fish", "cod", "haddock", "tuna", "tilapia", "white fish"], per100g: [110, 23, 0, 1, 0, 0], each: 150 },
  { words: ["tofu"], per100g: [80, 8, 2, 5, 1, 0] },
  { words: ["rice"], per100g: [360, 7, 79, 1, 1, 0] },
  { words: ["pasta", "spaghetti", "penne", "macaroni", "linguine", "fettuccine", "tagliatelle", "rigatoni", "lasagne", "noodle", "couscous"], per100g: [360, 13, 72, 2, 3, 3] },
  { words: ["flour", "cornstarch", "cornflour", "semolina", "polenta"], per100g: [360, 10, 76, 1, 3, 0] },
  { words: ["oats", "oatmeal"], per100g: [380, 13, 66, 7, 10, 1] },
  { words: ["bread", "tortilla", "pitta", "pita", "naan", "bun", "baguette", "breadcrumbs"], per100g: [265, 9, 49, 3, 3, 5], each: 40 },
  { words: ["pastry", "puff pastry", "shortcrust"], per100g: [550, 7, 45, 38, 2, 2] },
  { words: ["sugar", "honey", "syrup", "treacle", "jam"], per100g: [390, 0, 100, 0, 0, 98] },
  { words: ["chocolate", "cocoa"], per100g: [540, 6, 55, 32, 7, 45] },
  { words: ["almond", "peanut", "cashew", "walnut", "pecan", "hazelnut", "pistachio", "pine nut", "nuts", "seeds"], per100g: [600, 20, 18, 52, 8, 4] },
  { words: ["raisin", "sultana", "date", "dried apricot", "dried fruit"], per100g: [300, 3, 75, 1, 6, 60] },
  { words: ["sweet potato"], per100g: [86, 2, 20, 0, 3, 4], each: 150 },
  { words: ["potato", "potatoes"], per100g: [77, 2, 17, 0, 2, 1], each: 170 },
  { words: ["avocado"], per100g: [160, 2, 9, 15, 7, 1], each: 150 },
  { words: ["banana"], per100g: [89, 1, 23, 0, 3, 12], each: 120 },
  { words: ["apple", "pear"], per100g: [52, 0, 14, 0, 2, 10], each: 180 },
  { words: ["lemon", "lime"], per100g: [29, 1, 9, 0, 3, 2], each: 60 },
  { words: ["onion", "shallot", "leek"], per100g: [40, 1, 9, 0, 2, 4], each: 110 },
  { words: ["garlic"], per100g: [149, 6, 33, 1, 2, 1], each: 5 },
  { words: ["tomato"], per100g: [18, 1, 4, 0, 1, 3], each: 120 },
  { words: ["carrot"], per100g: [41, 1, 10, 0, 3, 5], each: 60 },
  { words: ["pepper", "capsicum"], per100g: [26, 1, 6, 0, 2, 4], each: 120 },
  { words: ["mushroom"], per100g: [22, 3, 3, 0, 1, 2], each: 20 },
  { words: ["peas", "sweetcorn", "corn"], per100g: [85, 5, 15, 1, 5, 5] },
  { words: ["spinach", "lettuce", "kale", "cabbage", "broccoli", "cauliflower", "celery", "cucumber", "asparagus"], per100g: [28, 2, 5, 0, 2, 2], each: 300 },
  { words: ["aubergine", "eggplant", "courgette", "zucchini", "squash", "pumpkin"], per100g: [25, 1, 6, 0, 2, 3], each: 250 },
  // Last, so "eggplant" and "egg noodles" are counted as what they are.
  { words: ["egg"], per100g: [143, 13, 1, 10, 0, 0], each: 50 },
];

// One spoonful, cup, etc. in grams (water-like; close enough for a rough estimate).
const UNIT_GRAMS: [RegExp, number][] = [
  [/^(kg|kilo|kilogram)s?$/, 1000],
  [/^(g|gr|gram|grams)$/, 1],
  [/^(l|litre|liter|litres|liters)$/, 1000],
  [/^(ml|millilitre|milliliter)s?$/, 1],
  [/^(cl)$/, 10],
  [/^(lb|lbs|pound)s?$/, 454],
  [/^(oz|ounce)s?$/, 28],
  [/^(tbsp|tbs|tblsp|tbls|tablespoon)s?$/, 15],
  [/^(tsp|teaspoon)s?$/, 5],
  [/^cups?$/, 240],
  [/^(can|cans|tin|tins)$/, 400],
  [/^(handful)s?$/, 30],
  [/^(pinch|dash|sprinkle|sprinkling)(es)?$/, 0.5],
  [/^(clove)s?$/, 5],
  [/^(slice)s?$/, 30],
];

const FRACTIONS: Record<string, number> = { "½": 0.5, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 0.25, "¾": 0.75, "⅛": 0.125 };

/** "1 1/2" → 1.5, "½" → 0.5, "250" → 250. Returns the number and what's left of the text. */
function leadingNumber(text: string): { value: number; rest: string } | null {
  const mixed = /^(?:(\d+)\s+)?(\d+)\/(\d+)/.exec(text);
  if (mixed) return { value: Number(mixed[1] ?? 0) + Number(mixed[2]) / Number(mixed[3]), rest: text.slice(mixed[0].length).trim() };
  const plain = /^(\d+(?:\.\d+)?)?\s*([½⅓⅔¼¾⅛])?/.exec(text);
  if (!plain || plain[0].trim() === "") return null;
  return { value: Number(plain[1] ?? 0) + (plain[2] ? FRACTIONS[plain[2]] : 0), rest: text.slice(plain[0].length).trim() };
}

function foodFor(ingredient: string): Food | undefined {
  const name = ingredient.toLowerCase();
  return FOODS.find((food) => food.words.some((word) => hasWordStarting(name, word)));
}

/** How many grams an amount like "250g", "2 tbsp", "1 1/2 cups", or "3" (of an onion) is, or null if it can't tell. */
function gramsOf(amount: string, food: Food): number | null {
  const text = amount.toLowerCase().replace(/(\d)([a-z½⅓⅔¼¾⅛])/g, "$1 $2").trim();
  if (/^(pinch|dash|sprinkle)/.test(text)) return 0.5;
  const parsed = leadingNumber(text);
  if (!parsed) return null;
  const unit = parsed.rest.split(/[\s.,(]+/)[0] ?? "";
  const grams = UNIT_GRAMS.find(([pattern]) => pattern.test(unit))?.[1];
  if (grams !== undefined) return parsed.value * grams;
  // No unit: a count of whole things, like "4" eggs or "2 large" onions.
  return food.each ? parsed.value * food.each : null;
}

/** A rough estimate from Homely's ingredient table, or null when it recognizes too little of the recipe to say. */
export function estimateFromTable(recipe: Recipe, servings: number = ASSUMED_SERVINGS): NutritionEstimate | null {
  const totals = [0, 0, 0, 0, 0, 0];
  let counted = 0;
  for (const ingredient of recipe.ingredients) {
    const food = foodFor(ingredient);
    const grams = food && gramsOf(recipe.amounts?.[ingredient] ?? "", food);
    if (!food || !grams) continue;
    counted++;
    food.per100g.forEach((value, index) => (totals[index] += (value * grams) / 100));
  }
  if (counted === 0) return null;
  const perServing = totals.map((total) => Math.round(total / servings));
  const [calories, protein, carbs, fat, fiber, sugar] = perServing;
  if (calories < 20) return null;
  return { servings, minutes: 0, calories, nutrition: { protein, carbs, fat, fiber, sugar } };
}

/** The online recipe with its estimated calories, servings, and time filled in. */
export function withEstimate(recipe: Recipe, estimate: NutritionEstimate | null, source: "ai" | "table"): Recipe {
  if (!recipe.web) return recipe;
  if (!estimate) return { ...recipe, servings: ASSUMED_SERVINGS, web: { ...recipe.web, estimate: undefined } };
  const nutrition: Nutrition = estimate.nutrition;
  return { ...recipe, calories: estimate.calories, servings: estimate.servings, time: estimate.minutes, nutrition, web: { ...recipe.web, estimate: source } };
}

/** AI estimates, saved so the same recipe is never estimated twice. */
const CACHE_KEY = "homely.webNutrition.v1";

export function readEstimateCache(storage: Storage | undefined = globalThis.localStorage): Record<string, NutritionEstimate> {
  try {
    const parsed = JSON.parse(storage?.getItem(CACHE_KEY) ?? "{}") as unknown;
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, NutritionEstimate>) : {};
  } catch {
    return {};
  }
}

export function saveEstimateCache(cache: Record<string, NutritionEstimate>, storage: Storage | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Not saved: the recipe is estimated again next visit.
  }
}

function isEstimate(value: unknown): value is NutritionEstimate {
  const estimate = value as Partial<NutritionEstimate> | null;
  const isCount = (number: unknown) => typeof number === "number" && Number.isFinite(number) && number >= 0;
  return (
    typeof estimate === "object" &&
    estimate !== null &&
    isCount(estimate.calories) &&
    isCount(estimate.minutes) &&
    isCount(estimate.servings) &&
    (estimate.servings ?? 0) >= 1 &&
    typeof estimate.nutrition === "object" &&
    ["protein", "carbs", "fat", "fiber", "sugar"].every((key) => isCount((estimate.nutrition as unknown as Record<string, unknown>)[key]))
  );
}

/** Asks Homely's AI to estimate an online recipe. Resolves to null if it can't, so the caller falls back to the table. */
export async function fetchAiEstimate(recipe: Recipe, signal?: AbortSignal): Promise<NutritionEstimate | null> {
  try {
    const response = await fetch("/api/nutrition", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        name: recipe.name.slice(0, 100),
        ingredients: recipe.ingredients.slice(0, 25).map((ingredient) => ({ ingredient: ingredient.slice(0, 60), amount: (recipe.amounts?.[ingredient] ?? "").slice(0, 60) })),
        steps: recipe.steps.slice(0, 40).map((step) => step.slice(0, 1500)),
      }),
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok || !isEstimate(body)) return null;
    recordEstimate();
    return body;
  } catch {
    return null;
  }
}
