import type { Cuisine, Recipe } from "./data/catalog";
import { newId } from "./newId";
import type { FridgeItem, Settings } from "./types";
import { daysUntil } from "./expiry";
import { hasSome } from "./stock";

/** Search filters, shared by searching Homely's recipes and generating new ones. */
export interface RecipeFilters {
  cuisine: Cuisine | null;
  maxMinutes: number | null;
  maxCalories: number | null;
}

export const NO_FILTERS: RecipeFilters = { cuisine: null, maxMinutes: null, maxCalories: null };

/** Asks the server to create recipes; returns them with fresh "g-" IDs. Throws an Error with a user-facing message. */
export async function generateRecipes(
  query: string,
  filters: RecipeFilters,
  items: FridgeItem[],
  settings: Settings,
  avoidNames: string[],
): Promise<Recipe[]> {
  const fridge = [...new Set(items.filter((item) => hasSome(item) && daysUntil(item.expiry) >= 0).map((item) => item.name.toLowerCase()))];
  let response: Response;
  try {
    response = await fetch("/api/recipes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: query.trim().slice(0, 80),
        ...filters,
        fridge: fridge.slice(0, 120),
        diet: settings.diet,
        allergies: settings.allergies,
        goal: settings.goals.join(", "),
        favoriteFoods: settings.favoriteFoods,
        avoidNames: avoidNames.slice(0, 80),
      }),
    });
  } catch {
    throw new Error("Couldn't reach Homely's AI. Check your connection and try again.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(body?.recipes)) {
    throw new Error(body?.error ?? `Creating recipes failed (error ${response.status}).`);
  }
  return (body.recipes as Omit<Recipe, "id">[]).map((recipe) => ({ ...recipe, id: `g-${newId()}` }));
}
