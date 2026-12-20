import type { Allergy, Cuisine, Diet, Goal } from "./data/catalog";

// Keep in sync with CATEGORIES in api/scan.ts (a test checks this).
export const CATEGORIES = [
  "Produce",
  "Dairy",
  "Protein",
  "Grains",
  "Condiments",
  "Frozen",
  "Drinks",
  "Other",
] as const;

export type Category = (typeof CATEGORIES)[number];

/** Something in the fridge or pantry. */
export interface FridgeItem {
  id: string;
  name: string;
  category: Category;
  quantity: number;
  unit: string;
  /** Local calendar date, YYYY-MM-DD. */
  expiry: string;
  /** ISO timestamp of when it was added. */
  addedAt: string;
  /** Where the expiry date came from. Missing on items saved before Homely tracked it. */
  expirySource?: ExpirySource;
  /** Why an estimated date is what it is, e.g. "Fresh berries: about 5 days refrigerated". */
  expiryNote?: string;
  /** For packages (flour, milk): the size of one, if the person entered it, like 2 kg. */
  packageSize?: PackageSize;
  /** With a package size: how much is left in grams, millilitres, or pieces. */
  amountLeft?: number;
  /** Without a package size: how full it is, set by the person. */
  level?: StockLevel;
}

/** How big one package is, like { amount: 2, unit: "kg" }. Units are those in amounts.ts. */
export interface PackageSize {
  amount: number;
  unit: string;
}

export type StockLevel = "full" | "half" | "low" | "empty";

export const EXPIRY_SOURCES = ["scan", "manual", "grocery", "sample", "typed"] as const;
/**
 * scan: estimated by the receipt/grocery scanner. manual: set by the user.
 * grocery: typical shelf life, from "Done shopping". sample: the example fridge.
 * typed: estimated from the name when the user added it by hand and kept Homely's date.
 */
export type ExpirySource = (typeof EXPIRY_SOURCES)[number];

export interface Settings {
  diet: Diet;
  /** One or more goals, in the order picked. */
  goals: Goal[];
  calorieGoal: number;
  allergies: Allergy[];
  /** Cuisines the user said they enjoy. */
  cuisines: Cuisine[];
  /** Foods the user said they love, lowercase, e.g. "salmon". */
  favoriteFoods: string[];
}

/** One meal in the log: something cooked, eaten, or both. */
export interface CookEntry {
  /** Set on every meal logged or loaded since nutrition tracking; used to edit or remove it. */
  id?: string;
  recipeId: string;
  /** ISO timestamp. */
  cookedAt: string;
  /** Servings the user ate. 0 means cooked for others. Meals from before nutrition tracking count as 1. */
  servingsEaten?: number;
  /** False when the user only ate it (e.g. leftovers) without cooking it in Homely. Missing means cooked. */
  cooked?: boolean;
}

/** Something the user (or a recipe suggestion) put on the grocery list by hand. */
export interface GroceryEntry {
  id: string;
  name: string;
  category: Category;
  /** Why it is on the list, e.g. "To try Shakshuka". */
  reason: string;
}

export interface GroceryState {
  added: GroceryEntry[];
  /** Keys (lowercase names) of items checked off in the store. */
  checked: string[];
  /** Automatic suggestions hidden until the given YYYY-MM-DD date. */
  hiddenUntil: Record<string, string>;
  /** How many of each item to buy, by key. Missing means 1. */
  amounts?: Record<string, number>;
}

/** One item as the scanner returns it, before the user reviews it. */
export interface ScannedItem {
  name: string;
  category: Category;
  quantity: number;
  unit: string;
  shelfLifeDays: number;
  /** One line explaining the estimate, e.g. "Fresh berries: about 5 days refrigerated". */
  shelfLifeNote: string;
  /** From a fridge or pantry scan: how full a package looks. */
  level?: Exclude<StockLevel, "empty">;
}

export interface ScanResult {
  photoKind: "receipt" | "groceries" | "fridge" | "other";
  items: ScannedItem[];
}

/** A folder of recipes the user made, like "Breakfast" or "Christmas". */
export interface RecipeFolder {
  id: string;
  name: string;
  /** Optional, like "Cozy dishes for the family dinner". Helps Homely suggest recipes that fit. */
  description?: string;
  recipeIds: string[];
}

export const MEAL_SLOTS = ["breakfast", "lunch", "dinner", "snack"] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

/** One recipe placed in the weekly meal plan. */
export interface PlannedMeal {
  id: string;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  slot: MealSlot;
  recipeId: string;
  /** Why Homely picked it, like "Uses spinach before it expires". Missing on meals the person placed. */
  reason?: string;
}
