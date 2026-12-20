import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RECIPES } from "./data/catalog";
import { DEFAULT_SETTINGS } from "./homelyStore";
import { cachedOnlineLibrary, downloadOnlineLibrary, isStale, readSavedLibrary } from "./onlineLibrary";
import { allRecipes, setOnlineRecipes } from "./recipeLibrary";
import { rankForYou, scoreRecipes } from "./recommend";
import type { Settings } from "./types";
import type { MealDbMeal } from "./webRecipes";

function meal(id: string, name: string, area: string, category: string, ingredients: string[]): MealDbMeal {
  const fields: MealDbMeal = { idMeal: id, strMeal: name, strArea: area, strCategory: category, strInstructions: "STEP 1\r\nCook everything together." };
  ingredients.forEach((ingredient, index) => (fields[`strIngredient${index + 1}`] = ingredient));
  return fields;
}

const MEALS: MealDbMeal[] = [
  meal("1", "Aloo Gobi", "Indian", "Vegetarian", ["Potatoes", "Cauliflower", "Turmeric"]),
  meal("2", "Butter Chicken", "Indian", "Chicken", ["Chicken", "Butter", "Tomatoes"]),
  meal("3", "Apple Pie", "American", "Dessert", ["Apples", "Flour", "Sugar"]),
  meal("4", "Bean Chili", "American", "Vegetarian", ["Kidney Beans", "Onion", "Tomatoes"]),
];

/** Answers each "first letter" request with the sample meals starting with that letter. */
function libraryFetch(url: string) {
  const letter = new URL(url).searchParams.get("f") ?? "";
  const meals = MEALS.filter((entry) => entry.strMeal.toLowerCase().startsWith(letter));
  return Promise.resolve(new Response(JSON.stringify({ meals: meals.length > 0 ? meals : null })));
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  setOnlineRecipes([]);
});

describe("the online recipe library", () => {
  it("downloads every letter, leaves out desserts, and saves it on the device", async () => {
    vi.stubGlobal("fetch", vi.fn(libraryFetch));
    const recipes = await downloadOnlineLibrary();
    expect(recipes.map((recipe) => recipe.name).sort()).toEqual(["Aloo Gobi", "Bean Chili", "Butter Chicken"]);
    expect(fetch).toHaveBeenCalledTimes(26);
    expect(readSavedLibrary()?.recipes).toHaveLength(3);
    expect(allRecipes()).toHaveLength(RECIPES.length + 3);
  });

  it("keeps most of the library when a few letters fail", async () => {
    vi.stubGlobal("fetch", vi.fn((url: string) => (url.endsWith("f=b") ? Promise.reject(new Error("offline")) : libraryFetch(url))));
    const recipes = await downloadOnlineLibrary();
    expect(recipes.map((recipe) => recipe.name)).toEqual(["Aloo Gobi"]);
  });

  it("is used from the device's copy for a week, then downloaded again", async () => {
    vi.stubGlobal("fetch", vi.fn(libraryFetch));
    const savedOn = new Date("2026-12-01T12:00:00");
    await downloadOnlineLibrary(undefined, localStorage, savedOn);
    setOnlineRecipes([]);
    expect(cachedOnlineLibrary()).toHaveLength(3);
    expect(isStale(readSavedLibrary(), new Date("2026-12-05T12:00:00"))).toBe(false);
    expect(isStale(readSavedLibrary(), new Date("2026-12-09T12:00:00"))).toBe(true);
    expect(isStale(null)).toBe(true);
  });

  it("changes what's recommended when the diet and cuisines change", async () => {
    vi.stubGlobal("fetch", vi.fn(libraryFetch));
    await downloadOnlineLibrary();
    const vegetarianIndian: Settings = { ...DEFAULT_SETTINGS, diet: "Vegetarian", cuisines: ["Indian"] };
    const ranked = rankForYou(scoreRecipes([], vegetarianIndian), vegetarianIndian);
    const indianCount = ranked.filter((recipe) => recipe.cuisine === "Indian").length;
    expect(ranked.slice(0, indianCount).every((recipe) => recipe.cuisine === "Indian")).toBe(true);
    expect(ranked.slice(0, indianCount).map((recipe) => recipe.name)).toContain("Aloo Gobi");
    expect(ranked.some((recipe) => recipe.name === "Butter Chicken")).toBe(false);
    expect(ranked.every((recipe) => recipe.tags.includes("vegetarian") || recipe.tags.includes("vegan"))).toBe(true);
  });
});
