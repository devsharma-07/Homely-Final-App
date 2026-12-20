import { describe, expect, it } from "vitest";
import { normalizeEstimate, readEstimateRequest } from "../api/nutrition";
import { ASSUMED_SERVINGS, estimateFromTable, withEstimate } from "./webNutrition";
import { mealToRecipe } from "./webRecipes";

function webRecipe(ingredients: [string, string][]) {
  return mealToRecipe({
    idMeal: "1",
    strMeal: "Test Dish",
    strInstructions: "Cook it.\nEat it.",
    ...Object.fromEntries(ingredients.flatMap(([name, measure], index) => [[`strIngredient${index + 1}`, name], [`strMeasure${index + 1}`, measure]])),
  });
}

describe("rough calories from Homely's ingredient table", () => {
  it("adds up what it recognizes, for 4 servings", () => {
    // 400 g rice (1440 kcal) + 2 tbsp olive oil (265) + 4 eggs (286) = 1991 kcal, about 498 a serving.
    const estimate = estimateFromTable(webRecipe([["Rice", "400g"], ["Olive Oil", "2 tbsp"], ["Eggs", "4"], ["Saffron", "a pinch"]]));
    expect(estimate?.servings).toBe(ASSUMED_SERVINGS);
    expect(estimate?.calories).toBeGreaterThan(470);
    expect(estimate?.calories).toBeLessThan(530);
  });

  it("reads fractions and doesn't mistake stock for chicken or eggplant for eggs", () => {
    const stock = estimateFromTable(webRecipe([["Chicken Stock", "1L"], ["Rice", "1 1/2 cups"]]));
    // 360 g of rice is about 1300 kcal; the stock adds almost nothing.
    expect(stock?.calories).toBeGreaterThan(300);
    expect(stock?.calories).toBeLessThan(380);
    const eggplant = estimateFromTable(webRecipe([["Eggplant", "2"]]));
    expect(eggplant?.nutrition.protein).toBeLessThan(5);
  });

  it("says nothing when it recognizes none of the ingredients", () => {
    expect(estimateFromTable(webRecipe([["Dragonfruit Essence", "3 drops"]]))).toBeNull();
  });

  it("fills an online recipe's calories and servings, and says how they were worked out", () => {
    const recipe = webRecipe([["Rice", "400g"]]);
    const estimated = withEstimate(recipe, { servings: 3, minutes: 25, calories: 480, nutrition: { protein: 9, carbs: 100, fat: 4, fiber: 1, sugar: 0 } }, "ai");
    expect(estimated).toMatchObject({ calories: 480, servings: 3, time: 25, web: { estimate: "ai" } });
    expect(withEstimate(recipe, null, "table")).toMatchObject({ calories: 0, servings: ASSUMED_SERVINGS, web: { estimate: undefined } });
  });
});

describe("the AI estimate server function", () => {
  it("rejects requests without ingredients", () => {
    expect(readEstimateRequest({ name: "Soup", ingredients: [], steps: [] })).toBe("The recipe needs 1 to 25 ingredients.");
    expect(readEstimateRequest({ name: "Soup", ingredients: [{ ingredient: "leeks", amount: "2" }], steps: ["Boil."] })).toMatchObject({ name: "Soup" });
  });

  it("keeps calories consistent with the macros and servings in range", () => {
    const estimate = normalizeEstimate({ servings: 40, minutes: 30, proteinGrams: 20, carbsGrams: 50, fatGrams: 10, fiberGrams: 5, sugarGrams: 6 });
    expect(estimate).toMatchObject({ servings: 12, calories: 20 * 4 + 50 * 4 + 10 * 9 });
  });
});
