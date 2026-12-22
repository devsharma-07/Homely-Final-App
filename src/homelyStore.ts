import { useCallback, useRef, useState } from "react";
import { readSession, type CookingSession } from "./cooking";
import { ALLERGIES, CUISINES, DIETS, GOALS, SAMPLE_FRIDGE, type Allergy, type Cuisine, type Diet, type Goal, type Recipe } from "./data/catalog";
import { addDays } from "./expiry";
import { allRecipes, readGeneratedRecipe, setGeneratedRecipes } from "./recipeLibrary";
import {
  CATEGORIES,
  EXPIRY_SOURCES,
  type CookEntry,
  type ExpirySource,
  type FridgeItem,
  type GroceryEntry,
  type GroceryState,
  MEAL_SLOTS,
  type MealSlot,
  type PlannedMeal,
  type RecipeFolder,
  type Settings,
  type StockLevel,
} from "./types";
import { unitInfo } from "./amounts";
import { groceryKey } from "./grocery";
import { newId } from "./newId";
import { STOCK_LEVELS } from "./stock";
import { MAX_SERVINGS } from "./nutrition";

// Named before the app was renamed Homely. Changing it would make everyone's saved
// fridge, preferences, and grocery list disappear, so it stays.
const STORAGE_KEY = "larder.v1";

export const DEFAULT_SETTINGS: Settings = {
  diet: "Omnivore",
  goals: ["Increase Protein"],
  calorieGoal: 2200,
  allergies: [],
  cuisines: [],
  favoriteFoods: [],
};

export const EMPTY_GROCERY: GroceryState = { added: [], checked: [], hiddenUntil: {}, amounts: {} };

export interface HomelyState {
  items: FridgeItem[];
  settings: Settings;
  /** False until the welcome setup has been finished or skipped. */
  onboarded: boolean;
  cookLog: CookEntry[];
  grocery: GroceryState;
  /** YYYY-MM-DD: don't show the "time for a grocery run" alert before this date. */
  shopAlertSnoozedUntil: string | null;
  /** The recipe being cooked step by step, if any. */
  cooking: CookingSession | null;
  /** Recipes Gemini made for this user, online recipes they saved, and their own, newest first. */
  generatedRecipes: Recipe[];
  /** Recipe IDs the user marked with ♡. */
  favorites: string[];
  /** Recipe IDs the user opened, newest first. */
  recentlyViewed: string[];
  folders: RecipeFolder[];
  /** The weekly meal plan: recipes placed in breakfast, lunch, dinner, or snacks on a day. */
  mealPlan: PlannedMeal[];
}

export const EMPTY_STATE: HomelyState = {
  items: [],
  settings: DEFAULT_SETTINGS,
  onboarded: false,
  cookLog: [],
  grocery: EMPTY_GROCERY,
  shopAlertSnoozedUntil: null,
  cooking: null,
  generatedRecipes: [],
  favorites: [],
  recentlyViewed: [],
  folders: [],
  mealPlan: [],
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function isCategory(value: unknown): value is FridgeItem["category"] {
  return CATEGORIES.includes(value as FridgeItem["category"]);
}

function isFridgeItem(value: unknown): value is FridgeItem {
  const item = asRecord(value);
  return (
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    isCategory(item.category) &&
    typeof item.quantity === "number" &&
    typeof item.unit === "string" &&
    typeof item.expiry === "string" &&
    DATE_PATTERN.test(item.expiry) &&
    typeof item.addedAt === "string"
  );
}

/** Keeps an item's date source and note only if they are valid; the item itself is kept either way. */
function readFridgeItem(item: FridgeItem): FridgeItem {
  const { expirySource, expiryNote, packageSize, amountLeft, level, ...rest } = item;
  const size = asRecord(packageSize);
  const validSize = typeof size.amount === "number" && size.amount > 0 && typeof size.unit === "string" && unitInfo(size.unit) !== null;
  return {
    ...rest,
    ...(EXPIRY_SOURCES.includes(expirySource as ExpirySource) ? { expirySource } : {}),
    ...(typeof expiryNote === "string" && expiryNote.length > 0 ? { expiryNote } : {}),
    ...(validSize ? { packageSize: { amount: size.amount as number, unit: size.unit as string } } : {}),
    ...(validSize && typeof amountLeft === "number" && amountLeft >= 0 ? { amountLeft } : {}),
    ...(STOCK_LEVELS.includes(level as StockLevel) ? { level } : {}),
  };
}

function isCookEntry(value: unknown): value is CookEntry {
  const entry = asRecord(value);
  return typeof entry.recipeId === "string" && typeof entry.cookedAt === "string";
}

/** Fills in what older meals lack: an ID, and 1 serving eaten (they were logged before servings were asked). */
function readCookEntry(entry: CookEntry): CookEntry {
  const servings = entry.servingsEaten;
  return {
    id: typeof entry.id === "string" ? entry.id : newId(),
    recipeId: entry.recipeId,
    cookedAt: entry.cookedAt,
    servingsEaten: typeof servings === "number" && Number.isFinite(servings) && servings >= 0 && servings <= MAX_SERVINGS ? servings : 1,
    cooked: entry.cooked !== false,
  };
}

function isGroceryEntry(value: unknown): value is GroceryEntry {
  const entry = asRecord(value);
  return typeof entry.id === "string" && typeof entry.name === "string" && isCategory(entry.category) && typeof entry.reason === "string";
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

/** The saved goals, from before multiple goals (a single "goal") too; always at least one. */
function readGoals(saved: Record<string, unknown>): Goal[] {
  const valid = [...new Set(stringList(saved.goals ?? [saved.goal]))].filter((goal): goal is Goal => GOALS.includes(goal as Goal));
  return valid.length > 0 ? valid : DEFAULT_SETTINGS.goals;
}

/** Keeps each saved setting only if it is still a valid choice. */
export function readSettings(value: unknown): Settings {
  const saved = asRecord(value);
  return {
    diet: DIETS.includes(saved.diet as Diet) ? (saved.diet as Diet) : DEFAULT_SETTINGS.diet,
    goals: readGoals(saved),
    calorieGoal: isValidCalorieGoal(saved.calorieGoal) ? saved.calorieGoal : DEFAULT_SETTINGS.calorieGoal,
    allergies: stringList(saved.allergies).filter((allergy): allergy is Allergy => ALLERGIES.includes(allergy as Allergy)),
    cuisines: stringList(saved.cuisines).filter((cuisine): cuisine is Cuisine => CUISINES.includes(cuisine as Cuisine)),
    favoriteFoods: stringList(saved.favoriteFoods),
  };
}

function readFolders(value: unknown): RecipeFolder[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(asRecord)
    .filter((folder) => typeof folder.id === "string" && typeof folder.name === "string")
    .map((folder) => ({
      id: folder.id as string,
      name: folder.name as string,
      ...(typeof folder.description === "string" && folder.description ? { description: folder.description } : {}),
      recipeIds: stringList(folder.recipeIds),
    }));
}

function readMealPlan(value: unknown): PlannedMeal[] {
  if (!Array.isArray(value)) return [];
  return value.map(asRecord).flatMap((meal): PlannedMeal[] => {
    if (typeof meal.id !== "string" || typeof meal.recipeId !== "string" || typeof meal.date !== "string" || !DATE_PATTERN.test(meal.date)) return [];
    if (!MEAL_SLOTS.includes(meal.slot as MealSlot)) return [];
    const reason = typeof meal.reason === "string" && meal.reason ? { reason: meal.reason } : {};
    return [{ id: meal.id, date: meal.date, slot: meal.slot as MealSlot, recipeId: meal.recipeId, ...reason }];
  });
}

function readGrocery(value: unknown): GroceryState {
  const saved = asRecord(value);
  // Keys saved before "Bananas" and "banana" matched are rewritten the current way, so nothing on the list is lost.
  const hiddenUntil = Object.fromEntries(
    Object.entries(asRecord(saved.hiddenUntil))
      .filter((entry): entry is [string, string] => typeof entry[1] === "string" && DATE_PATTERN.test(entry[1]))
      .map(([key, date]) => [groceryKey(key), date]),
  );
  const amounts = Object.fromEntries(
    Object.entries(asRecord(saved.amounts))
      .filter((entry): entry is [string, number] => isGroceryAmount(entry[1]))
      .map(([key, amount]) => [groceryKey(key), amount]),
  );
  return {
    added: Array.isArray(saved.added) ? saved.added.filter(isGroceryEntry) : [],
    checked: [...new Set(stringList(saved.checked).map(groceryKey))],
    hiddenUntil,
    amounts,
  };
}

export const MAX_GROCERY_AMOUNT = 99;

/** A whole number of things to buy, 1 to 99. */
export function isGroceryAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_GROCERY_AMOUNT;
}

export function isValidCalorieGoal(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 800 && value <= 6000;
}

/** Turns "Salmon, avocado ,, Dark Chocolate" into ["salmon", "avocado", "dark chocolate"]. */
export function parseFavoriteFoods(text: string): string[] {
  const foods = text
    .split(",")
    .map((food) => food.trim().toLowerCase())
    .filter((food) => food.length > 0 && food.length <= 40);
  return [...new Set(foods)].slice(0, 20);
}

/** Reads the saved state, skipping anything malformed. Never throws. */
export function loadState(storage: Storage | undefined = globalThis.localStorage, key: string = STORAGE_KEY): HomelyState {
  try {
    const raw = storage?.getItem(key);
    if (!raw) {
      setGeneratedRecipes([]);
      return EMPTY_STATE;
    }
    const saved = asRecord(JSON.parse(raw));
    // Load generated recipes first: the cooking session and meal log may refer to them.
    const generatedRecipes = Array.isArray(saved.generatedRecipes)
      ? saved.generatedRecipes.map(readGeneratedRecipe).filter((recipe): recipe is Recipe => recipe !== null)
      : [];
    setGeneratedRecipes(generatedRecipes);
    return {
      items: Array.isArray(saved.items) ? saved.items.filter(isFridgeItem).map(readFridgeItem) : [],
      settings: readSettings(saved.settings),
      onboarded: saved.onboarded === true,
      cookLog: Array.isArray(saved.cookLog) ? saved.cookLog.filter(isCookEntry).map(readCookEntry) : [],
      grocery: readGrocery(saved.grocery),
      shopAlertSnoozedUntil:
        typeof saved.shopAlertSnoozedUntil === "string" && DATE_PATTERN.test(saved.shopAlertSnoozedUntil) ? saved.shopAlertSnoozedUntil : null,
      cooking: readSession(saved.cooking, allRecipes()),
      generatedRecipes,
      favorites: stringList(saved.favorites),
      recentlyViewed: stringList(saved.recentlyViewed),
      folders: readFolders(saved.folders),
      mealPlan: readMealPlan(saved.mealPlan),
    };
  } catch {
    setGeneratedRecipes([]);
    return EMPTY_STATE;
  }
}

/** True when this browser has readable data saved under `key`. */
export function hasSavedState(key: string, storage: Storage = localStorage): boolean {
  try {
    return Array.isArray(asRecord(JSON.parse(storage.getItem(key) ?? "null")).items);
  } catch {
    return false;
  }
}

export function saveState(state: HomelyState, storage: Storage | undefined = globalThis.localStorage, key: string = STORAGE_KEY): boolean {
  try {
    storage?.setItem(key, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function sampleFridge(today: Date = new Date()): FridgeItem[] {
  return SAMPLE_FRIDGE.map(([name, category, quantity, unit, days]) => ({
    id: newId(),
    name,
    category,
    quantity,
    unit,
    expiry: addDays(today, days),
    addedAt: today.toISOString(),
    expirySource: "sample" as const,
  }));
}

/** Sorts soonest-expiring first, then by name. */
export function sortByExpiry(items: FridgeItem[]): FridgeItem[] {
  return [...items].sort((a, b) => a.expiry.localeCompare(b.expiry) || a.name.localeCompare(b.name));
}

/** Everything Homely remembers, saved to this browser under `storageKey` so it survives a refresh. */
export function useHomely(storageKey: string = STORAGE_KEY) {
  const [state, setState] = useState<HomelyState>(() => loadState(globalThis.localStorage, storageKey));
  const [saveFailed, setSaveFailed] = useState(false);
  /** The newest state, even before React has re-rendered with it. */
  const newest = useRef(state);
  const getState = useCallback(() => newest.current, []);

  /** Replaces the whole state; also used to undo by restoring an earlier snapshot. False if the browser wouldn't save it. */
  const replaceState = useCallback((next: HomelyState): boolean => {
    setGeneratedRecipes(next.generatedRecipes);
    newest.current = next;
    setState(next);
    const saved = saveState(next, globalThis.localStorage, storageKey);
    setSaveFailed(!saved);
    return saved;
  }, [storageKey]);

  const update = useCallback((changes: Partial<HomelyState>) => replaceState({ ...state, ...changes }), [state, replaceState]);

  return { state, saveFailed, getState, replaceState, update };
}
