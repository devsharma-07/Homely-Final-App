// Every change a user can make, as a function from the old state to the new one.
import { startSession, type CookingSession } from "./cooking";
import type { Recipe, RecipePhoto } from "./data/catalog";
import { addDays } from "./expiry";
import { groceryKey, hideUntil, shopCheckedItems, takeIngredients, type GroceryList } from "./grocery";
import { isGroceryAmount, sampleFridge, type HomelyState } from "./homelyStore";
import { newId } from "./newId";
import { adjustStock } from "./stock";
import { GENERATED_RECIPES_KEPT } from "./search";
import type { FridgeItem, GroceryEntry, PlannedMeal, Settings } from "./types";

export function addItems(state: HomelyState, items: FridgeItem[]): HomelyState {
  return { ...state, items: [...state.items, ...items] };
}

export function removeItem(state: HomelyState, id: string): HomelyState {
  return { ...state, items: state.items.filter((item) => item.id !== id) };
}

/** Removes several fridge items at once, e.g. everything the current filter shows. */
export function removeItems(state: HomelyState, ids: string[]): HomelyState {
  const remove = new Set(ids);
  return { ...state, items: state.items.filter((item) => !remove.has(item.id)) };
}

export function adjustQuantity(state: HomelyState, id: string, delta: number): HomelyState {
  return { ...state, items: state.items.map((item) => (item.id === id ? adjustStock(item, delta) : item)) };
}


/** Saves an edited item from its details (quantity, level, size, date). A new date is the user's own, so it stops being an estimate. */
export function updateItem(state: HomelyState, updated: FridgeItem): HomelyState {
  return {
    ...state,
    items: state.items.map((item) => {
      if (item.id !== updated.id) return item;
      if (updated.expiry === item.expiry) return updated;
      return { ...updated, expirySource: "manual" as const, expiryNote: undefined };
    }),
  };
}

export function saveSettings(state: HomelyState, settings: Settings): HomelyState {
  return { ...state, settings };
}

export function finishOnboarding(state: HomelyState, settings: Settings, loadSample: boolean): HomelyState {
  return { ...state, items: loadSample ? [...sampleFridge(), ...state.items] : state.items, settings, onboarded: true };
}

/** Logs a cooked meal and takes its ingredients out of the fridge. */
/** Logs a cooked meal and takes its ingredients out of the fridge. servingsEaten 0 means it was for others. */
export function cookRecipe(
  state: HomelyState,
  recipe: Recipe,
  now: Date = new Date(),
  servingsEaten = 1,
): { state: HomelyState; used: string[] } {
  const { items, used } = takeIngredients(state.items, recipe, now);
  const entry = { id: newId(), recipeId: recipe.id, cookedAt: now.toISOString(), servingsEaten, cooked: true };
  return { state: { ...state, items, cookLog: [...state.cookLog, entry] }, used };
}

/** Logs a meal that was eaten but not cooked in Homely (e.g. leftovers): no ingredients are used. */
export function logMealEaten(state: HomelyState, recipe: Recipe, servingsEaten: number, now: Date = new Date()): HomelyState {
  const entry = { id: newId(), recipeId: recipe.id, cookedAt: now.toISOString(), servingsEaten, cooked: false };
  return { ...state, cookLog: [...state.cookLog, entry] };
}

/** Changes how much of a logged meal was eaten. */
export function updateMealServings(state: HomelyState, id: string, servingsEaten: number): HomelyState {
  return { ...state, cookLog: state.cookLog.map((entry) => (entry.id === id ? { ...entry, servingsEaten } : entry)) };
}

/** Removes a meal from the log. Ingredients already used are not put back. */
export function removeMeal(state: HomelyState, id: string): HomelyState {
  return { ...state, cookLog: state.cookLog.filter((entry) => entry.id !== id) };
}

/** Starts step-by-step cooking. */
export function startCooking(state: HomelyState, recipe: Recipe): HomelyState {
  return { ...state, cooking: startSession(recipe) };
}

export function updateCooking(state: HomelyState, cooking: CookingSession | null): HomelyState {
  return { ...state, cooking };
}

/** "Done" on the last step: logs the meal like "I made this" and ends the session. */
export function finishCooking(state: HomelyState, recipe: Recipe, now: Date = new Date(), servingsEaten = 1): { state: HomelyState; used: string[] } {
  const { state: cooked, used } = cookRecipe(state, recipe, now, servingsEaten);
  return { state: { ...cooked, cooking: null }, used };
}

/**
 * Saves newly generated recipes, newest first. Keeps the most recent ones plus the user's own
 * and any they have cooked, logged, are cooking, favorited, or put in a folder, so nothing they kept is lost.
 */
export function addGeneratedRecipes(state: HomelyState, recipes: Recipe[]): HomelyState {
  const inUse = new Set([
    ...state.cookLog.map((entry) => entry.recipeId),
    ...(state.cooking ? [state.cooking.recipeId] : []),
    ...state.favorites,
    ...state.folders.flatMap((folder) => folder.recipeIds),
  ]);
  const all = [...recipes, ...state.generatedRecipes];
  const kept = all.filter((recipe, index) => index < GENERATED_RECIPES_KEPT || inUse.has(recipe.id) || recipe.id.startsWith("u-"));
  return { ...state, generatedRecipes: kept };
}

/**
 * Saves an online recipe the user is cooking or logging, so their meal history and cooking mode
 * can still find it after the search results are gone. Replaces an earlier copy with the newer estimate.
 */
export function saveWebRecipe(state: HomelyState, recipe: Recipe): HomelyState {
  if (!recipe.web) return state;
  const others = state.generatedRecipes.filter((saved) => saved.id !== recipe.id);
  return addGeneratedRecipes({ ...state, generatedRecipes: others }, [recipe]);
}

/** How many recently opened recipes My Recipes remembers. */
export const RECENTLY_VIEWED_KEPT = 20;

/** Remembers that a recipe was opened, newest first. */
export function viewRecipe(state: HomelyState, recipeId: string): HomelyState {
  const recentlyViewed = [recipeId, ...state.recentlyViewed.filter((id) => id !== recipeId)].slice(0, RECENTLY_VIEWED_KEPT);
  return { ...state, recentlyViewed };
}

/** Adds or removes a ♡. An online recipe is saved first so the favorite still opens later. */
export function toggleFavorite(state: HomelyState, recipe: Recipe): HomelyState {
  if (state.favorites.includes(recipe.id)) return { ...state, favorites: state.favorites.filter((id) => id !== recipe.id) };
  return { ...saveWebRecipe(state, recipe), favorites: [recipe.id, ...state.favorites] };
}

export const FOLDER_NAME_MAX = 40;
export const FOLDER_DESCRIPTION_MAX = 120;

/** The optional description, trimmed; an empty one is left off. */
function descriptionPart(description: string): { description?: string } {
  const trimmed = description.trim().slice(0, FOLDER_DESCRIPTION_MAX);
  return trimmed ? { description: trimmed } : {};
}

/** Makes a new, empty folder. Names are trimmed; an empty name is ignored. */
export function createFolder(state: HomelyState, name: string, id: string = newId(), description = ""): HomelyState {
  const trimmed = name.trim().slice(0, FOLDER_NAME_MAX);
  if (!trimmed) return state;
  return { ...state, folders: [...state.folders, { id, name: trimmed, ...descriptionPart(description), recipeIds: [] }] };
}

/** Changes a folder's name and description. An empty name is ignored; an empty description removes it. */
export function editFolder(state: HomelyState, folderId: string, name: string, description = ""): HomelyState {
  const trimmed = name.trim().slice(0, FOLDER_NAME_MAX);
  if (!trimmed) return state;
  return {
    ...state,
    folders: state.folders.map((folder) =>
      folder.id === folderId ? { id: folder.id, name: trimmed, ...descriptionPart(description), recipeIds: folder.recipeIds } : folder,
    ),
  };
}

/** Deletes a folder. The recipes in it stay in Homely. */
export function deleteFolder(state: HomelyState, folderId: string): HomelyState {
  return { ...state, folders: state.folders.filter((folder) => folder.id !== folderId) };
}

/** Puts a recipe in a folder, or takes it out if it's already there. */
export function toggleInFolder(state: HomelyState, folderId: string, recipe: Recipe): HomelyState {
  const folder = state.folders.find((candidate) => candidate.id === folderId);
  if (!folder) return state;
  const inFolder = folder.recipeIds.includes(recipe.id);
  const base = inFolder ? state : saveWebRecipe(state, recipe);
  const recipeIds = inFolder ? folder.recipeIds.filter((id) => id !== recipe.id) : [recipe.id, ...folder.recipeIds];
  return { ...base, folders: base.folders.map((candidate) => (candidate.id === folderId ? { ...candidate, recipeIds } : candidate)) };
}

/** Where "Add recipes" puts recipes: Favorites, or one of the user's folders by id. */
export type FolderTarget = "favorites" | { folderId: string };

/** Adds several recipes to Favorites or a folder at once, newest first, skipping ones already there. */
export function addRecipesTo(state: HomelyState, target: FolderTarget, recipes: Recipe[]): HomelyState {
  const current = target === "favorites" ? state.favorites : state.folders.find((folder) => folder.id === target.folderId)?.recipeIds;
  if (!current) return state;
  const fresh = recipes.filter((recipe, index) => !current.includes(recipe.id) && recipes.findIndex((other) => other.id === recipe.id) === index);
  if (fresh.length === 0) return state;
  const saved = fresh.reduce(saveWebRecipe, state);
  const recipeIds = [...fresh.map((recipe) => recipe.id), ...current];
  if (target === "favorites") return { ...saved, favorites: recipeIds };
  return { ...saved, folders: saved.folders.map((folder) => (folder.id === target.folderId ? { ...folder, recipeIds } : folder)) };
}

/** Saves a recipe the user typed in. */
export function addOwnRecipe(state: HomelyState, recipe: Recipe): HomelyState {
  return { ...state, generatedRecipes: [recipe, ...state.generatedRecipes] };
}

/** Saves photos found for AI-made and typed-in recipes, by recipe id. */
export function setRecipePhotos(state: HomelyState, photos: Record<string, RecipePhoto>): HomelyState {
  if (!state.generatedRecipes.some((recipe) => photos[recipe.id])) return state;
  return {
    ...state,
    generatedRecipes: state.generatedRecipes.map((recipe) => (photos[recipe.id] ? { ...recipe, photo: photos[recipe.id] } : recipe)),
  };
}

/** Adds grocery entries, skipping names already on the list. `amounts` says how many of each to buy (by key), 1 if not given. */
export function addGroceryEntries(state: HomelyState, entries: GroceryEntry[], amounts: Record<string, number> = {}): HomelyState {
  const existing = new Set(state.grocery.added.map((entry) => groceryKey(entry.name)));
  const fresh = entries.filter((entry) => {
    const key = groceryKey(entry.name);
    if (existing.has(key)) return false;
    existing.add(key);
    return true;
  });
  const newAmounts = Object.fromEntries(fresh.map((entry) => groceryKey(entry.name)).filter((key) => isGroceryAmount(amounts[key])).map((key) => [key, amounts[key]]));
  return { ...state, grocery: { ...state.grocery, added: [...state.grocery.added, ...fresh], amounts: { ...state.grocery.amounts, ...newAmounts } } };
}

/** Sets how many of an item to buy. */
export function setGroceryAmount(state: HomelyState, key: string, amount: number): HomelyState {
  if (!isGroceryAmount(amount)) return state;
  return { ...state, grocery: { ...state.grocery, amounts: { ...state.grocery.amounts, [key]: amount } } };
}

/** "Check all" ticks everything on the list; "Uncheck all" unticks it. */
export function setAllGroceriesChecked(state: HomelyState, list: GroceryList, checked: boolean): HomelyState {
  const keys = [...list.auto.map((item) => item.key), ...list.added.map((entry) => groceryKey(entry.name))];
  return { ...state, grocery: { ...state.grocery, checked: checked ? [...new Set([...state.grocery.checked, ...keys])] : state.grocery.checked.filter((key) => !keys.includes(key)) } };
}

/** The amounts, minus the given keys: they're off the list, so a later visit starts at 1 again. */
function amountsWithout(amounts: Record<string, number> | undefined, keys: ReadonlySet<string>): Record<string, number> {
  return Object.fromEntries(Object.entries(amounts ?? {}).filter(([key]) => !keys.has(key)));
}

export function toggleGroceryChecked(state: HomelyState, key: string): HomelyState {
  const checked = state.grocery.checked.includes(key) ? state.grocery.checked.filter((other) => other !== key) : [...state.grocery.checked, key];
  return { ...state, grocery: { ...state.grocery, checked } };
}

export function removeGroceryEntry(state: HomelyState, id: string): HomelyState {
  const removed = state.grocery.added.find((entry) => entry.id === id);
  const key = removed ? groceryKey(removed.name) : "";
  return {
    ...state,
    grocery: {
      ...state.grocery,
      added: state.grocery.added.filter((entry) => entry.id !== id),
      checked: state.grocery.checked.filter((other) => other !== key),
      amounts: amountsWithout(state.grocery.amounts, new Set([key])),
    },
  };
}

/** "Not needed": hides an automatic suggestion for a week. */
export function hideSuggestion(state: HomelyState, key: string, today: Date = new Date()): HomelyState {
  return {
    ...state,
    grocery: {
      ...state.grocery,
      hiddenUntil: { ...state.grocery.hiddenUntil, [key]: hideUntil(today) },
      checked: state.grocery.checked.filter((other) => other !== key),
    },
  };
}

/**
 * Takes items off the grocery list without buying them. Items you added are
 * deleted; automatic suggestions are hidden for a week, since they come from
 * your fridge and would otherwise reappear right away.
 */
function clearGroceries(state: HomelyState, list: GroceryList, keys: ReadonlySet<string>, today: Date): HomelyState {
  const hideUntilDate = hideUntil(today);
  const hidden = { ...state.grocery.hiddenUntil };
  for (const item of list.auto) if (keys.has(item.key)) hidden[item.key] = hideUntilDate;
  return {
    ...state,
    grocery: {
      added: state.grocery.added.filter((entry) => !keys.has(groceryKey(entry.name))),
      checked: state.grocery.checked.filter((key) => !keys.has(key)),
      hiddenUntil: hidden,
      amounts: amountsWithout(state.grocery.amounts, keys),
    },
  };
}

/** "Clear list": empties the whole grocery list. */
export function clearGroceryList(state: HomelyState, list: GroceryList, today: Date = new Date()): HomelyState {
  const keys = new Set([...list.auto.map((item) => item.key), ...list.added.map((entry) => groceryKey(entry.name))]);
  return clearGroceries(state, list, keys, today);
}

/** "Clear checked": removes only ticked items, without adding them to the fridge. */
export function clearCheckedGroceries(state: HomelyState, list: GroceryList, today: Date = new Date()): HomelyState {
  return clearGroceries(state, list, new Set(state.grocery.checked), today);
}

/** Moves checked-off groceries into the fridge and off the list. */
export function finishShopping(state: HomelyState, list: GroceryList, now: Date = new Date()): { state: HomelyState; boughtCount: number } {
  const { items, boughtKeys } = shopCheckedItems(state.items, list, state.grocery.checked, now, state.grocery.amounts);
  const bought = new Set(boughtKeys);
  return {
    state: {
      ...state,
      items,
      grocery: {
        ...state.grocery,
        added: state.grocery.added.filter((entry) => !bought.has(groceryKey(entry.name))),
        checked: state.grocery.checked.filter((key) => !bought.has(key)),
        amounts: amountsWithout(state.grocery.amounts, bought),
      },
    },
    boughtCount: boughtKeys.length,
  };
}

export function snoozeShopAlert(state: HomelyState, today: Date = new Date()): HomelyState {
  return { ...state, shopAlertSnoozedUntil: addDays(today, 1) };
}

/** Replaces the weekly meal plan. */
export function setMealPlan(state: HomelyState, mealPlan: PlannedMeal[]): HomelyState {
  return { ...state, mealPlan };
}
