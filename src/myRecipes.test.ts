import { describe, expect, it } from "vitest";
import * as actions from "./actions";
import { RECIPES } from "./data/catalog";
import { EMPTY_STATE } from "./homelyStore";
import { buildOwnRecipe, EMPTY_OWN_RECIPE, parseIngredientLine } from "./ownRecipe";
import { mealToRecipe } from "./webRecipes";

const shakshuka = RECIPES[0];

describe("favorites, folders, and recently viewed", () => {
  it("toggles a favorite, and saves an online recipe so it still opens later", () => {
    const web = mealToRecipe({ idMeal: "9", strMeal: "Leek Broth", strIngredient1: "Leeks", strInstructions: "Simmer." });
    let state = actions.toggleFavorite(EMPTY_STATE, web);
    expect(state.favorites).toEqual(["w-9"]);
    expect(state.generatedRecipes.map((recipe) => recipe.id)).toEqual(["w-9"]);
    state = actions.toggleFavorite(state, web);
    expect(state.favorites).toEqual([]);
  });

  it("makes, fills, edits, and deletes folders without losing the recipes", () => {
    let state = actions.createFolder(EMPTY_STATE, "  Breakfast  ", "f1");
    expect(actions.createFolder(state, "   ")).toBe(state);
    state = actions.toggleInFolder(state, "f1", shakshuka);
    expect(state.folders).toEqual([{ id: "f1", name: "Breakfast", recipeIds: [shakshuka.id] }]);
    state = actions.editFolder(state, "f1", "Brunch", "  Slow weekend mornings  ");
    expect(state.folders[0]).toMatchObject({ name: "Brunch", description: "Slow weekend mornings" });
    // An empty description removes it; an empty name changes nothing.
    state = actions.editFolder(state, "f1", "Brunch", "   ");
    expect(state.folders[0]).not.toHaveProperty("description");
    expect(actions.editFolder(state, "f1", "  ")).toBe(state);
    expect(actions.toggleInFolder(state, "f1", shakshuka).folders[0].recipeIds).toEqual([]);
    expect(actions.deleteFolder(state, "f1").folders).toEqual([]);
  });

  it("remembers the 20 most recently opened recipes, newest first, without repeats", () => {
    let state = EMPTY_STATE;
    for (let index = 0; index < 25; index++) state = actions.viewRecipe(state, `r${index}`);
    state = actions.viewRecipe(state, "r10");
    expect(state.recentlyViewed).toHaveLength(actions.RECENTLY_VIEWED_KEPT);
    expect(state.recentlyViewed.slice(0, 2)).toEqual(["r10", "r24"]);
    expect(state.recentlyViewed.filter((id) => id === "r10")).toHaveLength(1);
  });
});

describe("typing in your own recipe", () => {
  it("splits each ingredient line into an amount and a name", () => {
    expect(parseIngredientLine("2 cups rice")).toEqual({ name: "rice", amount: "2 cups" });
    expect(parseIngredientLine("1 1/2 tbsp of olive oil")).toEqual({ name: "olive oil", amount: "1 1/2 tbsp" });
    expect(parseIngredientLine("3 eggs")).toEqual({ name: "eggs", amount: "3" });
    expect(parseIngredientLine("- Salt")).toEqual({ name: "salt", amount: "" });
    expect(parseIngredientLine("4 ounces ciabatta (about 3 cups), cut into cubes")).toEqual({ name: "ciabatta", amount: "4 ounces, cut into cubes (about 3 cups)" });
    expect(parseIngredientLine("salt, to taste")).toEqual({ name: "salt", amount: "to taste" });
  });

  it("says what to fix when the form is incomplete", () => {
    const result = buildOwnRecipe({ ...EMPTY_OWN_RECIPE, servings: "0", calories: "lots" });
    expect("errors" in result && Object.keys(result.errors).sort()).toEqual(["calories", "ingredients", "name", "servings", "steps"]);
  });

  it("builds a recipe that cooking mode and nutrition can use, estimating calories when left blank", () => {
    const result = buildOwnRecipe(
      { ...EMPTY_OWN_RECIPE, name: "Egg Fried Rice", servings: "2", minutes: "20", ingredients: "2 cups rice\n3 eggs\n1 tbsp butter", steps: "1. Cook the rice.\n2. Fry with eggs for 5 minutes." },
      "u-test",
    );
    if (!("recipe" in result)) throw new Error("expected a recipe");
    expect(result.recipe).toMatchObject({
      id: "u-test",
      ingredients: ["rice", "eggs", "butter"],
      amounts: { rice: "2 cups", eggs: "3", butter: "1 tbsp" },
      steps: ["Cook the rice.", "Fry with eggs for 5 minutes."],
      tags: ["vegetarian"],
      allergens: ["dairy", "eggs"],
      servings: 2,
      time: 20,
    });
    expect(result.recipe.calories).toBeGreaterThan(400);
  });
});

describe("adding several recipes to a folder at once", () => {
  it("adds them newest first to Favorites or a folder, skipping ones already there", () => {
    const [, parfait, omelette] = RECIPES;
    let state = actions.createFolder(EMPTY_STATE, "Breakfast", "f1");
    state = actions.toggleInFolder(state, "f1", shakshuka);
    state = actions.addRecipesTo(state, { folderId: "f1" }, [parfait, shakshuka, omelette, parfait]);
    expect(state.folders[0].recipeIds).toEqual([parfait.id, omelette.id, shakshuka.id]);
    expect(actions.addRecipesTo(state, { folderId: "f1" }, [shakshuka])).toBe(state);
    expect(actions.addRecipesTo(state, { folderId: "missing" }, [parfait])).toBe(state);
    expect(actions.addRecipesTo(state, "favorites", [omelette, parfait]).favorites).toEqual([omelette.id, parfait.id]);
  });
});
