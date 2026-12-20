import { describe, expect, it } from "vitest";
import { cleanPlan, readMealPlanRequest } from "../api/meal-plan";
import { DEFAULT_SETTINGS } from "./homelyStore";
import { addDays } from "./expiry";
import { addMeal, emptySlots, generateLocally, moveMeal, planDays, planStatuses, statusLabel, suggestMeals, suitedSlots, weekSummary } from "./mealPlan";
import { planWeek } from "./mealPlanClient";
import { RECIPES } from "./data/catalog";
import type { Category, FridgeItem, PlannedMeal } from "./types";

const today = new Date(2026, 11, 6, 12); // Sunday, Dec 6, 2026, noon
const days = planDays(today);
const omelette = RECIPES.find((recipe) => recipe.name === "Veggie Omelette")!;
const parfait = RECIPES.find((recipe) => recipe.name === "Greek Yogurt Parfait")!;

function item(name: string, category: Category, quantity: number, unit: string, daysLeft: number): FridgeItem {
  return { id: name, name, category, quantity, unit, expiry: addDays(today, daysLeft), addedAt: today.toISOString() };
}

const fridge = [
  item("Eggs", "Protein", 6, "count", 20),
  item("Spinach", "Produce", 1, "bag", 10),
  item("Bell Pepper", "Produce", 2, "count", 10),
  item("Cheddar Cheese", "Dairy", 1, "block", 20),
  item("Butter", "Dairy", 1, "stick", 30),
];

function meal(id: string, date: string, recipeId: string, slot: PlannedMeal["slot"] = "breakfast"): PlannedMeal {
  return { id, date, slot, recipeId };
}

describe("the meal plan's view of the fridge", () => {
  it("counts what earlier meals use up: two omelettes take all 6 eggs, so the third is missing eggs", () => {
    const plan = [meal("a", days[0], omelette.id), meal("b", days[1], omelette.id), meal("c", days[2], omelette.id)];
    const statuses = planStatuses(fridge, plan, [], days, today);
    expect(statusLabel(statuses.get("a")!)).toBe("Ready");
    expect(statusLabel(statuses.get("b")!)).toBe("Ready");
    expect(statuses.get("c")).toMatchObject({ kind: "missing", names: ["eggs"] });
  });

  it("doesn't count a meal twice once it has been cooked today", () => {
    const plan = [meal("a", days[0], omelette.id), meal("b", days[1], omelette.id)];
    // After cooking today's omelette, the fridge has 3 eggs left and the log says it was eaten.
    const afterCooking = fridge.map((food) => (food.name === "Eggs" ? { ...food, quantity: 3 } : food));
    const cookLog = [{ id: "m1", recipeId: omelette.id, cookedAt: today.toISOString(), servingsEaten: 1, cooked: true }];
    const statuses = planStatuses(afterCooking, plan, cookLog, days, today);
    expect(statusLabel(statuses.get("a")!)).toBe("Eaten");
    expect(statusLabel(statuses.get("b")!)).toBe("Ready");
  });

  it("treats food that will have expired by a later day as gone on that day", () => {
    const yogurtFridge = [item("Greek Yogurt", "Dairy", 2, "cups", 1), item("Banana", "Produce", 3, "count", 10), item("Oats", "Grains", 1, "box", 40), item("Honey", "Condiments", 1, "jar", 200)];
    const [onSunday] = suggestMeals(yogurtFridge, [], [], DEFAULT_SETTINGS, days[0], "breakfast", today, [parfait]);
    const [onFriday] = suggestMeals(yogurtFridge, [], [], DEFAULT_SETTINGS, days[5], "breakfast", today, [parfait]);
    expect(onSunday.recipe.expired).toEqual([]);
    expect(onFriday.recipe.expired.map((entry) => entry.itemName)).toEqual(["Greek Yogurt"]);
  });
});

describe("suggestions and generating a week", () => {
  it("puts breakfast dishes in breakfast and main meals in lunch or dinner", () => {
    expect(suitedSlots(omelette)).toEqual(["breakfast"]);
    expect(suitedSlots(RECIPES.find((recipe) => recipe.name === "Chicken Stir Fry")!)).toEqual(["lunch", "dinner"]);
  });

  it("leaves out recipes the person's diet doesn't allow", () => {
    const vegan = { ...DEFAULT_SETTINGS, diet: "Vegan" as const };
    const suggestions = suggestMeals(fridge, [], [], vegan, days[0], null, today);
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions.every((suggestion) => suggestion.recipe.tags.includes("vegan"))).toBe(true);
  });

  it("fills every empty meal from today on, and keeps the meals already planned", () => {
    const mine = meal("mine", days[2], parfait.id, "dinner");
    const plan = generateLocally(fridge, [mine], [], DEFAULT_SETTINGS, days, today);
    expect(plan).toContainEqual(mine);
    expect(plan).toHaveLength(7 * 4);
    expect(emptySlots(plan, days, today)).toEqual([]);
  });

  it("never plans a day that has already gone by", () => {
    const lastWeek = planDays(today, -1);
    expect(generateLocally(fridge, [], [], DEFAULT_SETTINGS, lastWeek, today)).toEqual([]);
  });

  it("moves a meal to another day and meal, dropping the reason that was about the old spot", () => {
    const plan = addMeal([], omelette.id, days[0], "breakfast", "Uses spinach before it expires");
    const [moved] = moveMeal(plan, plan[0].id, days[3], "lunch");
    expect(moved).toEqual({ id: plan[0].id, recipeId: omelette.id, date: days[3], slot: "lunch" });
  });

  it("sums up the week and the food it saves", () => {
    const plan = [
      { ...meal("a", days[0], omelette.id), reason: "Uses spinach before it expires" },
      { ...meal("b", days[0], parfait.id, "lunch"), reason: "Uses bananas before they expire" },
      meal("c", days[3], omelette.id),
    ];
    expect(weekSummary(plan, days)).toEqual({ planned: 3, days: 2, savedFoods: ["spinach", "bananas"] });
  });
});

describe("planning the week with AI", () => {
  const input = { items: fridge, plan: [], cookLog: [], settings: DEFAULT_SETTINGS, days, mode: "fill" as const, today, library: RECIPES };

  it("uses the AI's picks, and Homely fills any meal the AI left empty", async () => {
    const result = await planWeek(input, async (request) => [{ ...request.slots[0], id: omelette.id, reason: "Uses spinach first" }]);
    expect(result.plan.find((planned) => planned.date === days[0] && planned.slot === "breakfast")).toMatchObject({ recipeId: omelette.id, reason: "Uses spinach first" });
    expect(result.added).toBe(28);
    expect(result.note).toMatch(/left 27 meals empty/);
  });

  it("plans the week on its own when the AI is busy, and says so", async () => {
    const result = await planWeek(input, async () => {
      throw new Error("busy");
    });
    expect(result.added).toBe(28);
    expect(result.note).toMatch(/AI is busy/);
  });

  it("starts over when asked, replacing this week's meals but not past ones", async () => {
    const past = meal("past", addDays(today, -1), parfait.id);
    const thisWeek = meal("now", days[1], parfait.id, "dinner");
    const result = await planWeek({ ...input, plan: [past, thisWeek], mode: "replace" }, async () => []);
    expect(result.plan).toContainEqual(past);
    expect(result.plan.some((planned) => planned.id === "now")).toBe(false);
    // Homely plans all 28 meals itself here, checking the fridge after each, which takes a couple of
    // seconds and can pass 5 when the whole suite runs at once.
  }, 15_000);
});

describe("the meal plan server function", () => {
  const candidate = { id: "r2", name: "Veggie Omelette", suits: ["breakfast"], ingredients: ["eggs"], calories: 380 };
  const slot = { date: "2026-12-06", slot: "breakfast" };

  it("rejects requests with nothing to plan or bad slots", () => {
    expect(readMealPlanRequest({ slots: [], candidates: [candidate] })).toMatch(/Send 1 to 28 meals/);
    expect(readMealPlanRequest({ slots: [{ date: "Sunday", slot: "breakfast" }], candidates: [candidate] })).toBe("A meal to plan is malformed.");
    expect(readMealPlanRequest({ slots: [{ ...slot, slot: "brunch" }], candidates: [candidate] })).toBe("A meal to plan is malformed.");
  });

  it("keeps one meal per asked-for slot, from offered recipes only", () => {
    const request = { slots: [slot as { date: string; slot: "breakfast" }], candidates: [candidate] };
    const meals = cleanPlan(
      {
        meals: [
          { ...slot, id: "r2", reason: "uses eggs first." },
          { ...slot, id: "r2", reason: "again" },
          { date: "2026-12-07", slot: "lunch", id: "r2", reason: "not asked for" },
          { ...slot, id: "made-up", reason: "not offered" },
        ],
      },
      request,
    );
    expect(meals).toEqual([{ ...slot, id: "r2", reason: "Uses eggs first" }]);
  });
});
