import { afterEach, describe, expect, it } from "vitest";
import { ALLERGIES as SERVER_ALLERGIES, CUISINES as SERVER_CUISINES, DIETS as SERVER_DIETS, normalizeRecipes, readGenerateRequest, type GenerateRequest } from "../api/recipes";
import { addGeneratedRecipes } from "./actions";
import { ALLERGIES, CUISINES, DIETS, RECIPES, type Recipe } from "./data/catalog";
import { DEFAULT_SETTINGS, EMPTY_STATE, type HomelyState } from "./homelyStore";
import { recipeFor, totalsFor } from "./nutrition";
import { NO_FILTERS } from "./recipeClient";
import { findRecipe, readGeneratedRecipe, setGeneratedRecipes } from "./recipeLibrary";
import { scoreRecipes } from "./recommend";
import { dishesLabel, groupResults, matchesSearch, searchRecipes, GENERATED_RECIPES_KEPT } from "./search";

afterEach(() => setGeneratedRecipes([]));

function generated(id: string, overrides: Partial<Recipe> = {}): Recipe {
  return {
    id,
    name: `Generated ${id}`,
    emoji: "🍝",
    cuisine: "Italian",
    ingredients: ["pasta", "garlic", "spinach"],
    tags: ["vegetarian"],
    goalTags: [],
    allergens: ["gluten"],
    calories: 450,
    time: 20,
    servings: 2,
    steps: ["Boil pasta, about 10 minutes.", "Toss with garlic and spinach."],
    nutrition: { protein: 14, carbs: 70, fat: 13, fiber: 4, sugar: 3 },
    ...overrides,
  };
}

describe("searching recipes", () => {
  it("matches names, ingredients, cuisines, and plurals", () => {
    const shakshuka = RECIPES.find((recipe) => recipe.name === "Shakshuka")!;
    expect(matchesSearch(shakshuka, "shakshuka")).toBe(true);
    expect(matchesSearch(shakshuka, "eggs tomatoes")).toBe(true);
    expect(matchesSearch(shakshuka, "mediterranean")).toBe(true);
    expect(matchesSearch(shakshuka, "chicken")).toBe(false);
  });

  it("applies cuisine, time, and calorie filters", () => {
    const pasta = searchRecipes(RECIPES, "pasta", NO_FILTERS).map((recipe) => recipe.name);
    expect(pasta).toEqual(["Creamy Chicken Alfredo", "Pesto Pasta"]);
    const quickMexican = searchRecipes(RECIPES, "", { cuisine: "Mexican", maxMinutes: 15, maxCalories: null });
    expect(quickMexican.every((recipe) => recipe.cuisine === "Mexican" && recipe.time <= 15)).toBe(true);
    expect(quickMexican.length).toBeGreaterThan(0);
    expect(searchRecipes(RECIPES, "", { cuisine: null, maxMinutes: null, maxCalories: 300 }).every((recipe) => recipe.calories <= 300)).toBe(true);
  });

  it("separates egg dishes from recipes that only use eggs", () => {
    const { dishes, alsoUses } = groupResults(searchRecipes(RECIPES, "eggs", NO_FILTERS), "eggs");
    expect(dishes.map((recipe) => recipe.name)).toEqual(["Veggie Omelette", "Avocado Toast with Egg", "Shakshuka"]);
    expect(alsoUses.map((recipe) => recipe.name)).toEqual(["Veggie Fried Rice", "Banana Oat Pancakes"]);
    expect(dishesLabel("eggs")).toBe("Egg dishes");
    expect(dishesLabel("black beans")).toBe("Black bean dishes");
  });

  it("does not split searches that are not about an ingredient", () => {
    const mediterranean = searchRecipes(RECIPES, "mediterranean", NO_FILTERS);
    expect(groupResults(mediterranean, "mediterranean")).toEqual({ dishes: mediterranean, alsoUses: [] });
  });
});

describe("the recipe library", () => {
  it("makes generated recipes work everywhere built-in ones do", () => {
    const pasta = generated("g-1");
    setGeneratedRecipes([pasta]);
    expect(findRecipe("g-1")).toBe(pasta);
    expect(scoreRecipes([], DEFAULT_SETTINGS).some((recipe) => recipe.id === "g-1")).toBe(true);
    const meal = { id: "m", recipeId: "g-1", cookedAt: new Date().toISOString(), servingsEaten: 1, cooked: true };
    expect(recipeFor(meal)).toBe(pasta);
    expect(totalsFor([meal]).calories).toBe(450);
  });

  it("only trusts complete generated recipes when loading", () => {
    expect(readGeneratedRecipe(generated("g-1"))).not.toBeNull();
    expect(readGeneratedRecipe(generated("r99"))).toBeNull();
    expect(readGeneratedRecipe({ ...generated("g-2"), steps: [] })).toBeNull();
    expect(readGeneratedRecipe({ ...generated("g-3"), cuisine: "Martian" })).toBeNull();
    expect(readGeneratedRecipe({ ...generated("g-4"), nutrition: { protein: 1 } })).toBeNull();
  });

  it("keeps the newest generated recipes, plus any that were cooked, so no meal goes missing", () => {
    const old = generated("g-old");
    let state: HomelyState = { ...EMPTY_STATE, generatedRecipes: [old], cookLog: [{ id: "m", recipeId: "g-old", cookedAt: new Date().toISOString() }] };
    state = addGeneratedRecipes(state, Array.from({ length: GENERATED_RECIPES_KEPT }, (_, index) => generated(`g-${index}`)));
    expect(state.generatedRecipes).toHaveLength(GENERATED_RECIPES_KEPT + 1);
    expect(state.generatedRecipes.some((recipe) => recipe.id === "g-old")).toBe(true);
    const unused = addGeneratedRecipes({ ...EMPTY_STATE, generatedRecipes: [old] }, Array.from({ length: GENERATED_RECIPES_KEPT }, (_, index) => generated(`g-${index}`)));
    expect(unused.generatedRecipes.some((recipe) => recipe.id === "g-old")).toBe(false);
  });
});

describe("the recipe generator's safety checks", () => {
  const request: GenerateRequest = {
    query: "pasta",
    cuisine: null,
    maxMinutes: 30,
    maxCalories: 600,
    fridge: ["spinach"],
    diet: "Vegetarian",
    allergies: ["nuts"],
    goal: "Increase Protein",
    favoriteFoods: [],
    avoidNames: ["Pesto Pasta"],
  };
  const raw = {
    name: "Spinach Pasta",
    emoji: "🍝",
    cuisine: "Italian" as const,
    ingredients: ["Pasta", " spinach ", "garlic", "pasta"],
    mainIngredients: ["Spinach", "noodles"],
    amounts: [{ ingredient: "pasta", amount: " 200 g " }, { ingredient: "garlic", amount: "2 cloves" }, { ingredient: "basil", amount: "1 cup" }],
    dietTags: ["vegetarian" as const],
    allergens: ["gluten" as const],
    servings: 2,
    minutes: 20,
    steps: ["Boil pasta, about 10 minutes.", "Wilt spinach, about 2 minutes.", "Combine."],
    proteinGrams: 18,
    carbsGrams: 70,
    fatGrams: 12,
    fiberGrams: 6,
    sugarGrams: 4,
    fitsGoal: true,
  };

  it("cleans up a good recipe and recomputes calories from the macros", () => {
    const [recipe] = normalizeRecipes([raw], request);
    expect(recipe).toMatchObject({ name: "Spinach Pasta", ingredients: ["pasta", "spinach", "garlic"], mainIngredients: ["spinach"], amounts: { pasta: "200 g", garlic: "2 cloves" }, calories: 460, goalTags: ["Increase Protein"] });
  });

  it("drops recipes that break the diet, allergies, filters, or repeat one already shown", () => {
    const rejected = [
      { ...raw, name: "Chicken Pasta", dietTags: ["omnivore" as const] },
      { ...raw, name: "Walnut Pasta", allergens: ["nuts" as const] },
      { ...raw, name: "Slow Pasta", minutes: 90 },
      { ...raw, name: "Huge Pasta", carbsGrams: 200 },
      { ...raw, name: "pesto pasta" },
    ];
    expect(normalizeRecipes(rejected, request)).toEqual([]);
  });

  it("rejects malformed requests", () => {
    expect(readGenerateRequest(null)).toBe("Request body must be JSON.");
    expect(readGenerateRequest({ ...request, diet: "Carnivore" })).toBe("Unknown diet.");
    expect(readGenerateRequest({ ...request, query: "x".repeat(200) })).toMatch(/too long/);
    expect(readGenerateRequest({ ...request, maxMinutes: 10_000 })).toMatch(/out of range/);
    expect(readGenerateRequest(request)).toEqual(request);
  });

  it("uses the same cuisines, diets, and allergies as the app", () => {
    expect([...SERVER_CUISINES]).toEqual([...CUISINES]);
    expect([...SERVER_DIETS]).toEqual([...DIETS]);
    expect([...SERVER_ALLERGIES]).toEqual([...ALLERGIES]);
  });
});
