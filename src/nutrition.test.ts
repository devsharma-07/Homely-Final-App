import { describe, expect, it } from "vitest";
import { cookRecipe, logMealEaten, removeMeal, updateMealServings } from "./actions";
import { RECIPES } from "./data/catalog";
import { DEFAULT_SETTINGS, EMPTY_STATE, loadState } from "./homelyStore";
import { dayStatus, formatServings, mealDescription, parseServings, mealsOn, mealsToReachGoal, nutritionGoals, totalsFor, type NutritionTotals } from "./nutrition";
import { scoreRecipes } from "./recommend";

const shakshuka = RECIPES.find((recipe) => recipe.name === "Shakshuka")!;
const pancakes = RECIPES.find((recipe) => recipe.name === "Banana Oat Pancakes")!;
const lunch = new Date(2026, 9, 31, 12, 30);
const dinner = new Date(2026, 9, 31, 19, 0);
const yesterday = new Date(2026, 9, 30, 19, 0);

describe("recipe nutrition", () => {
  it("gives every recipe protein, carbs, and fat that add up to about its calories", () => {
    for (const recipe of RECIPES) {
      const { protein, carbs, fat } = recipe.nutrition;
      const fromMacros = protein * 4 + carbs * 4 + fat * 9;
      expect(Math.abs(fromMacros - recipe.calories) / recipe.calories, recipe.name).toBeLessThan(0.05);
    }
  });
});

describe("daily goals", () => {
  it("splits the calorie goal into protein, carbs, and fat by goal, averaging several goals", () => {
    const goals = nutritionGoals({ ...DEFAULT_SETTINGS, calorieGoal: 2000, goals: ["Increase Protein"] });
    expect(goals).toMatchObject({ calories: 2000, protein: 150, carbs: 200, fat: 67, fiber: 28, sugar: 50 });
    expect(nutritionGoals({ ...DEFAULT_SETTINGS, goals: ["Reduce Sugar"] }).sugar).toBe(25);
    // Protein shares 30%, 20%, and 25% average to 25% of 2,000 kcal: 125 g. Reduce Sugar lowers the sugar limit.
    const several = nutritionGoals({ ...DEFAULT_SETTINGS, calorieGoal: 2000, goals: ["Increase Protein", "Eat Healthier", "Reduce Sugar"] });
    expect(several).toMatchObject({ protein: 125, carbs: 217, fat: 70, sugar: 25 });
  });

  it("counts a day within 10% of the calorie goal as met", () => {
    expect(dayStatus(0, 2000)).toBe("none");
    expect(dayStatus(1700, 2000)).toBe("under");
    expect(dayStatus(1850, 2000)).toBe("met");
    expect(dayStatus(2200, 2000)).toBe("met");
    expect(dayStatus(2300, 2000)).toBe("over");
  });
});

describe("cooked versus eaten", () => {
  it("adds only the servings you ate, and nothing for a meal cooked for others", () => {
    let state = cookRecipe(EMPTY_STATE, shakshuka, lunch, 1.5).state;
    state = cookRecipe(state, pancakes, dinner, 0).state;
    state = cookRecipe(state, pancakes, yesterday, 1).state;
    const today = mealsOn(state.cookLog, lunch);
    expect(today.map((entry) => entry.recipeId)).toEqual([shakshuka.id, pancakes.id]);
    expect(totalsFor(today)).toMatchObject({ calories: 510, protein: 27, carbs: 24, fat: 33 });
    expect(mealDescription(today[0])).toBe("Cooked · ate 1½ servings");
    expect(mealDescription(today[1])).toBe("Cooked for others");
  });

  it("logs leftovers as eaten without using fridge ingredients", () => {
    const eggs = { id: "e", name: "Eggs", category: "Protein" as const, quantity: 6, unit: "count", expiry: "2026-11-20", addedAt: lunch.toISOString() };
    const state = logMealEaten({ ...EMPTY_STATE, items: [eggs] }, shakshuka, 1, lunch);
    expect(state.items[0].quantity).toBe(6);
    expect(mealDescription(state.cookLog[0])).toBe("Ate 1 serving");
    expect(totalsFor(state.cookLog).calories).toBe(shakshuka.calories);
  });

  it("lets you change the servings or remove a meal", () => {
    const state = cookRecipe(EMPTY_STATE, shakshuka, lunch, 1).state;
    const id = state.cookLog[0].id!;
    expect(totalsFor(updateMealServings(state, id, 2).cookLog).calories).toBe(shakshuka.calories * 2);
    expect(removeMeal(state, id).cookLog).toEqual([]);
  });

  it("counts meals logged before servings were asked as one serving eaten", () => {
    const storage = new Map<string, string>();
    const fake = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => void storage.set(key, value) } as Storage;
    fake.setItem("larder.v1", JSON.stringify({ cookLog: [{ recipeId: shakshuka.id, cookedAt: lunch.toISOString() }] }));
    const [meal] = loadState(fake).cookLog;
    expect(meal).toMatchObject({ recipeId: shakshuka.id, servingsEaten: 1, cooked: true });
    expect(typeof meal.id).toBe("string");
  });

  it("formats servings with halves", () => {
    expect([0, 0.5, 1, 1.5, 2].map(formatServings)).toEqual(["0", "½", "1", "1½", "2"]);
    expect([0.75, 2.3, 1 / 3].map(formatServings)).toEqual(["0.75", "2.3", "0.33"]);
  });

  it("reads a typed-in serving count and rejects ones that make no sense", () => {
    expect(parseServings(" 0.75 ")).toEqual({ servings: 0.75 });
    expect(parseServings("3")).toEqual({ servings: 3 });
    expect(parseServings("")).toHaveProperty("error");
    expect(parseServings("two")).toHaveProperty("error");
    expect(parseServings("-1")).toHaveProperty("error");
    expect(parseServings("50")).toHaveProperty("error");
  });
});

describe("meals to reach today's goal", () => {
  const settings = { ...DEFAULT_SETTINGS, goals: ["Increase Protein" as const], calorieGoal: 2200 };
  const goals = nutritionGoals(settings);
  const recipes = scoreRecipes([], settings, lunch, RECIPES);
  const ate = (calories: number, protein: number): NutritionTotals => ({ calories, protein, carbs: 0, fat: 0, fiber: 0, sugar: 0 });

  it("suggests meals that fit the calories left, skipping ones already eaten today", () => {
    const meals = mealsToReachGoal(recipes, ate(1700, 60), goals, settings.goals, new Set([shakshuka.id]));
    expect(meals).toHaveLength(3);
    for (const { recipe, reason } of meals) {
      expect(recipe.calories).toBeLessThanOrEqual(500 * 1.1);
      expect(recipe.id).not.toBe(shakshuka.id);
      expect(reason).toMatch(/g of the 105 g protein you have left/);
    }
  });

  it("suggests nothing once the goal is reached", () => {
    expect(mealsToReachGoal(recipes, ate(2100, 160), goals, settings.goals, new Set())).toEqual([]);
  });
});
