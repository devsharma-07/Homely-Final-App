import { describe, expect, it } from "vitest";
import {
  addGroceryEntries,
  clearCheckedGroceries,
  clearGroceryList,
  cookRecipe,
  finishShopping,
  hideSuggestion,
  setAllGroceriesChecked,
  setGroceryAmount,
  toggleGroceryChecked,
} from "./actions";
import { RECIPES } from "./data/catalog";
import { addDays } from "./expiry";
import {
  autoGroceryItems,
  buildGroceryList,
  exploreRecipes,
  groceryKey,
  groceryUnit,
  groceryUnitLabel,
  guessCategory,
  learnedCuisines,
  shouldSuggestShopping,
  takeIngredients,
} from "./grocery";
import { DEFAULT_SETTINGS, EMPTY_GROCERY, EMPTY_STATE, parseFavoriteFoods, type HomelyState } from "./homelyStore";
import type { Category, FridgeItem } from "./types";

const today = new Date(2026, 9, 13, 12); // Oct 13, 2026, noon local time
const omelette = RECIPES.find((recipe) => recipe.name === "Veggie Omelette")!;
const tacos = RECIPES.find((recipe) => recipe.name === "Black Bean Tacos")!;

function item(name: string, category: Category, quantity: number, unit: string, days: number): FridgeItem {
  return { id: name, name, category, quantity, unit, expiry: addDays(today, days), addedAt: today.toISOString() };
}

function stateWith(items: FridgeItem[], changes: Partial<HomelyState> = {}): HomelyState {
  return { ...EMPTY_STATE, onboarded: true, items, ...changes };
}

const omeletteFridge = [
  item("Large Eggs", "Protein", 6, "count", 20),
  item("Spinach", "Produce", 1, "bag", 3),
  item("Red Bell Pepper", "Produce", 1, "count", 5),
  item("Cheddar Cheese", "Dairy", 1, "block", 14),
  item("Butter", "Dairy", 1, "stick", 30),
  item("Olive Oil", "Condiments", 1, "bottle", 200),
];

describe("cooking a recipe", () => {
  it("takes the recipe's amounts out of the fridge and logs the meal", () => {
    // Cheddar has a size, so its ¼ cup (about 25 g shredded) comes out; spinach and butter have none and stay as they are.
    const fridge = omeletteFridge.map((entry) => (entry.name === "Cheddar Cheese" ? { ...entry, packageSize: { amount: 200, unit: "g" } } : entry));
    const { state, used } = cookRecipe(stateWith(fridge), omelette, today);
    const find = (name: string) => state.items.find((fridgeItem) => fridgeItem.name === name)!;
    expect(find("Large Eggs").quantity).toBe(3);
    expect(find("Red Bell Pepper").quantity).toBe(0.5);
    expect(find("Spinach").quantity).toBe(1);
    expect(find("Butter").quantity).toBe(1);
    expect(find("Cheddar Cheese").amountLeft).toBe(174.8);
    expect(used).toEqual(["Large Eggs", "Red Bell Pepper", "Cheddar Cheese"]);
    expect(state.cookLog).toEqual([expect.objectContaining({ recipeId: omelette.id, cookedAt: today.toISOString(), servingsEaten: 1, cooked: true })]);
  });

  it("leaves packages without a size and expired food alone", () => {
    const fridge = [item("Rice", "Grains", 1, "bag", 100), item("Old Eggs", "Protein", 6, "count", -2), item("Eggs", "Protein", 6, "count", 10)];
    const fried = RECIPES.find((recipe) => recipe.name === "Veggie Fried Rice")!;
    const { items } = takeIngredients(fridge, fried, today);
    expect(items.map((fridgeItem) => fridgeItem.quantity)).toEqual([1, 6, 4]);
  });
});

describe("the grocery list", () => {
  it("lists used-up, last-one, and expired items", () => {
    const auto = autoGroceryItems(
      [
        item("Milk", "Dairy", 0, "carton", 4),
        item("Avocado", "Produce", 1, "count", 3),
        item("Yogurt", "Dairy", 2, "cups", -1),
        item("Rice", "Grains", 1, "bag", 90),
      ],
      [],
      today,
    );
    expect(auto.map((entry) => [entry.name, entry.reason])).toEqual([
      ["Milk", "Used up"],
      ["Avocado", "Last one left"],
      ["Yogurt", "Expired"],
    ]);
  });

  it("skips a low item when a fresh one with the same name is in stock", () => {
    const auto = autoGroceryItems([item("Milk", "Dairy", 0, "carton", 4), item("Milk", "Dairy", 1, "carton", 7)], [], today);
    expect(auto).toEqual([]);
  });

  it("adds missing ingredients for meals you have cooked", () => {
    const cookLog = [
      { recipeId: tacos.id, cookedAt: today.toISOString() },
      { recipeId: tacos.id, cookedAt: today.toISOString() },
    ];
    const fridge = [item("Black Beans", "Protein", 2, "cans", 300), item("Tortillas", "Grains", 6, "count", 6), item("Onion", "Produce", 3, "count", 20)];
    const meal = autoGroceryItems(fridge, cookLog, today).filter((entry) => entry.kind === "meal");
    expect(meal.map((entry) => entry.name)).toEqual(["Avocado", "Tomato", "Cheddar cheese"]);
    expect(meal[0].reason).toBe("For Black Bean Tacos (made 2×)");
  });

  it("ignores cooking from more than a month ago", () => {
    const longAgo = new Date(2026, 7, 1).toISOString();
    expect(autoGroceryItems([], [{ recipeId: tacos.id, cookedAt: longAgo }], today)).toEqual([]);
  });

  it("hides a suggestion marked 'Not needed' for a week", () => {
    const state = stateWith([item("Milk", "Dairy", 0, "carton", 4)]);
    const hidden = hideSuggestion(state, "milk", today);
    expect(buildGroceryList(hidden.items, [], hidden.grocery, today).auto).toEqual([]);
    expect(buildGroceryList(hidden.items, [], hidden.grocery, new Date(2026, 9, 21)).auto).toHaveLength(1);
  });
});

describe("cooking with expired food", () => {
  it("uses fresh food first, and expired food only when that's all there is", () => {
    const fresh = item("Eggs", "Protein", 6, "count", 10);
    const stale = { ...item("Eggs", "Protein", 6, "count", -3), id: "old-eggs" };
    expect(takeIngredients([stale, fresh], omelette, today).items.find((entry) => entry.id === "old-eggs")!.quantity).toBe(6);
    const { items, used } = takeIngredients([stale], omelette, today);
    expect(used).toContain("Eggs");
    expect(items[0].quantity).toBe(3);
  });
});

describe("what's left to buy", () => {
  it("lists automatic suggestions and hand-added items, minus anything checked off, and counts the same list", () => {
    const state = stateWith([item("Milk", "Dairy", 0, "carton", 4), item("Yogurt", "Dairy", 2, "cup", -1)], {
      grocery: { ...EMPTY_GROCERY, added: [{ id: "a1", name: "Bananas", category: "Produce", reason: "Added by you" }] },
    });
    const list = buildGroceryList(state.items, [], state.grocery, today);
    expect(list.toBuy.map((entry) => [entry.name, entry.reason])).toEqual([
      ["Milk", "Used up"],
      ["Yogurt", "Expired"],
      ["Bananas", "Added by you"],
    ]);
    expect(list.remaining).toBe(3);
    expect(list.toBuy.map((entry) => entry.source)).toEqual(["low", "low", "added"]);

    const checked = toggleGroceryChecked(state, "milk");
    const afterChecking = buildGroceryList(checked.items, [], checked.grocery, today);
    expect(afterChecking.toBuy.map((entry) => entry.name)).toEqual(["Yogurt", "Bananas"]);
    expect(afterChecking.remaining).toBe(2);
  });

  it("adds an ingredient as soon as cooking uses up the last of it", () => {
    const fridge = omeletteFridge.map((entry) => (entry.name === "Large Eggs" ? { ...entry, quantity: 4 } : entry));
    expect(buildGroceryList(fridge, [], EMPTY_GROCERY, today).toBuy.map((entry) => entry.name)).not.toContain("Large Eggs");
    const { state } = cookRecipe(stateWith(fridge), omelette, today);
    const afterCooking = buildGroceryList(state.items, state.cookLog, state.grocery, today).toBuy;
    expect(afterCooking.find((entry) => entry.name === "Large Eggs")?.reason).toBe("Last one left");
  });
});

describe("the 'time for a grocery run' alert", () => {
  const fridge = [item("Milk", "Dairy", 0, "carton", 4), item("Eggs", "Protein", 1, "count", 10), item("Spinach", "Produce", 1, "bag", -1)];

  it("appears once three things are needed, and not before", () => {
    expect(shouldSuggestShopping(buildGroceryList(fridge, [], EMPTY_GROCERY, today), null, today)).toBe(true);
    expect(shouldSuggestShopping(buildGroceryList(fridge.slice(0, 2), [], EMPTY_GROCERY, today), null, today)).toBe(false);
  });

  it("stays away for the day after 'Not now', and checked-off items don't count", () => {
    const list = buildGroceryList(fridge, [], EMPTY_GROCERY, today);
    expect(shouldSuggestShopping(list, "2026-10-14", today)).toBe(false);
    const checked = buildGroceryList(fridge, [], { ...EMPTY_GROCERY, checked: ["milk"] }, today);
    expect(shouldSuggestShopping(checked, null, today)).toBe(false);
  });
});

describe("finishing a shopping trip", () => {
  it("puts checked items in the fridge, replacing used-up ones, and clears them from the list", () => {
    let state = stateWith([item("Milk", "Dairy", 0, "carton", 4), item("Eggs", "Protein", 1, "count", 10)], {
      grocery: { ...EMPTY_GROCERY, added: [{ id: "c", name: "Coffee", category: "Drinks", reason: "Added by you" }] },
    });
    state = toggleGroceryChecked(state, "milk");
    state = toggleGroceryChecked(state, "coffee");
    const list = buildGroceryList(state.items, state.cookLog, state.grocery, today);
    const { state: after, boughtCount } = finishShopping(state, list, today);
    expect(boughtCount).toBe(2);
    expect(after.items.map((fridgeItem) => [fridgeItem.name, fridgeItem.quantity, fridgeItem.unit])).toEqual([
      ["Eggs", 1, "count"],
      ["Milk", 1, "carton"],
      ["Coffee", 1, "bag"],
    ]);
    expect(after.items.find((fridgeItem) => fridgeItem.name === "Milk")).toMatchObject({
      // Milk's own shelf life, not the general one for dairy.
      expiry: addDays(today, 7),
      expirySource: "grocery",
      expiryNote: "Milk: about 7 days in the fridge.",
    });
    expect(after.grocery.added).toEqual([]);
    expect(after.grocery.checked).toEqual([]);
  });

  // Regression: bought items used to come back as "1 count" and be flagged "Last one left" immediately.
  it("doesn't put anything you just bought back on the list", () => {
    let state = stateWith([item("Cheddar", "Dairy", 0, "block", 10), item("Avocado", "Produce", 1, "count", 3), item("Milk", "Dairy", 1, "carton", -1)]);
    for (const key of ["cheddar", "avocado", "milk"]) state = toggleGroceryChecked(state, key);
    const list = buildGroceryList(state.items, state.cookLog, state.grocery, today);
    expect(list.auto).toHaveLength(3);
    const { state: after } = finishShopping(state, list, today);
    expect(after.items.find((fridgeItem) => fridgeItem.name === "Avocado")?.quantity).toBe(2);
    expect(buildGroceryList(after.items, after.cookLog, after.grocery, today).auto).toEqual([]);
  });
});

describe("clearing the grocery list", () => {
  function listWithFourItems() {
    let state = stateWith([item("Milk", "Dairy", 0, "carton", 4), item("Eggs", "Protein", 1, "count", 10)], {
      grocery: {
        ...EMPTY_GROCERY,
        added: [
          { id: "c", name: "Coffee", category: "Drinks", reason: "Added by you" },
          { id: "l", name: "Lime", category: "Produce", reason: "To try Shrimp Tacos" },
        ],
      },
    });
    state = toggleGroceryChecked(state, "milk");
    state = toggleGroceryChecked(state, "coffee");
    return state;
  }
  const listOf = (state: HomelyState, when = today) => buildGroceryList(state.items, state.cookLog, state.grocery, when);

  it("'Clear checked' removes only ticked items and leaves the fridge alone", () => {
    const state = listWithFourItems();
    const after = clearCheckedGroceries(state, listOf(state), today);
    const list = listOf(after);
    expect(list.auto.map((entry) => entry.name)).toEqual(["Eggs"]);
    expect(list.added.map((entry) => entry.name)).toEqual(["Lime"]);
    expect(after.grocery.checked).toEqual([]);
    expect(after.items).toEqual(state.items);
  });

  it("'Clear list' empties everything, and automatic items stay away for a week", () => {
    const state = listWithFourItems();
    const after = clearGroceryList(state, listOf(state), today);
    expect(listOf(after).auto).toEqual([]);
    expect(listOf(after).added).toEqual([]);
    expect(listOf(after).remaining).toBe(0);
    expect(after.items).toEqual(state.items);
    expect(listOf(after, new Date(2026, 9, 21)).auto.map((entry) => entry.name)).toEqual(["Milk", "Eggs"]);
  });
});

describe("recipes to explore", () => {
  it("never suggests something you've already cooked", () => {
    const cookLog = [{ recipeId: omelette.id, cookedAt: today.toISOString() }];
    const ids = exploreRecipes([], DEFAULT_SETTINGS, cookLog, today, 50).map(({ recipe }) => recipe.id);
    expect(ids).not.toContain(omelette.id);
  });

  it("puts loved foods and liked cuisines first, and says why", () => {
    const [first] = exploreRecipes([], { ...DEFAULT_SETTINGS, favoriteFoods: ["shrimp"] }, [], today);
    expect(first.recipe.name).toBe("Shrimp Tacos");
    expect(first.reason).toBe("Uses shrimp, which you love");
    const mexican = exploreRecipes([], { ...DEFAULT_SETTINGS, cuisines: ["Mexican"] }, [], today);
    expect(mexican[0].recipe.cuisine).toBe("Mexican");
    expect(mexican[0].reason).toBe("Because you like Mexican food");
  });

  it("ranks a loved food above a liked cuisine", () => {
    const [first] = exploreRecipes([], { ...DEFAULT_SETTINGS, cuisines: ["Mexican"], favoriteFoods: ["salmon"] }, [], today);
    expect(first.recipe.name).toBe("Garlic Butter Salmon");
  });

  it("learns cuisines from what you cook", () => {
    const cookLog = [
      { recipeId: tacos.id, cookedAt: today.toISOString() },
      { recipeId: tacos.id, cookedAt: today.toISOString() },
      { recipeId: omelette.id, cookedAt: today.toISOString() },
    ];
    expect(learnedCuisines(cookLog)).toEqual([
      { cuisine: "Mexican", count: 2 },
      { cuisine: "Breakfast", count: 1 },
    ]);
    const [first] = exploreRecipes([], DEFAULT_SETTINGS, cookLog, today);
    expect(first.recipe.cuisine).toBe("Mexican");
    expect(first.reason).toBe("You've been cooking Mexican");
  });

  it("respects diet and allergies", () => {
    const picks = exploreRecipes([], { ...DEFAULT_SETTINGS, diet: "Vegetarian", allergies: ["dairy"] }, [], today, 50);
    expect(picks.length).toBeGreaterThan(0);
    expect(picks.every(({ recipe }) => !recipe.allergens.includes("dairy") && !recipe.tags.includes("omnivore"))).toBe(true);
  });
});

describe("small helpers", () => {
  it("guesses grocery categories", () => {
    expect(guessCategory("soy sauce")).toBe("Condiments");
    expect(guessCategory("coconut milk")).toBe("Condiments");
    expect(guessCategory("feta cheese")).toBe("Dairy");
    expect(guessCategory("chickpeas")).toBe("Protein");
    expect(guessCategory("lime")).toBe("Produce");
  });

  it("cleans up favorite foods typed with commas", () => {
    expect(parseFavoriteFoods("Salmon, avocado ,, Dark Chocolate, salmon")).toEqual(["salmon", "avocado", "dark chocolate"]);
  });
});

describe("how many to buy", () => {
  it("puts the amount on the list into the fridge: 2 dozen eggs to replace the used-up carton, and 3 bananas", () => {
    const eggs = item("Eggs", "Protein", 0, "dozen", 10);
    let state = stateWith([eggs]);
    state = addGroceryEntries(state, [{ id: "b", name: "Bananas", category: "Produce", reason: "Added by you" }], { [groceryKey("Bananas")]: 3 });
    state = setGroceryAmount(state, groceryKey("Eggs"), 2);
    const list = buildGroceryList(state.items, [], state.grocery, today);
    expect(list.toBuy.map((entry) => entry.name)).toEqual(["Eggs", "Bananas"]);

    state = setAllGroceriesChecked(state, list, true);
    expect(state.grocery.checked).toEqual(["egg", "banana"]);
    const { state: after, boughtCount } = finishShopping(state, list, today);
    expect(boughtCount).toBe(2);
    expect(after.items.map((food) => [food.name, food.quantity, food.unit])).toEqual([
      ["Eggs", 2, "dozen"],
      ["Bananas", 3, "count"],
    ]);
    // Bought items leave the list, and their amounts go with them.
    expect(after.grocery.amounts).toEqual({});
  });

  it("unchecks everything with Uncheck all, and ignores amounts that aren't 1 to 99", () => {
    let state = addGroceryEntries(stateWith([]), [{ id: "c", name: "Coffee", category: "Drinks", reason: "Added by you" }]);
    const list = buildGroceryList(state.items, [], state.grocery, today);
    state = setAllGroceriesChecked(setAllGroceriesChecked(state, list, true), list, false);
    expect(state.grocery.checked).toEqual([]);
    expect(setGroceryAmount(state, groceryKey("Coffee"), 0)).toBe(state);
    expect(setGroceryAmount(state, "coffee", 2.5)).toBe(state);
    expect(setGroceryAmount(state, "coffee", 100)).toBe(state);
  });

  it("shows the unit each item is bought in", () => {
    expect(groceryUnitLabel(groceryUnit("Eggs", "Protein", [], 2), 2)).toBe("dozen");
    expect(groceryUnitLabel(groceryUnit("Spinach", "Produce", [], 2), 2)).toBe("bags");
    expect(groceryUnitLabel(groceryUnit("Pasta", "Grains", [], 3), 3)).toBe("boxes");
    expect(groceryUnitLabel(groceryUnit("Bananas", "Produce", [], 3), 3)).toBe("");
    // A single unknown thing goes in as an "item", not 1 "count", which would read as the last one left.
    expect(groceryUnit("Paper towels", "Other", [], 1)).toBe("item");
  });
});

describe("matching the same food however it's written", () => {
  it("treats plurals, capitals, spaces, and punctuation as the same food", () => {
    expect(groceryKey("Bananas")).toBe(groceryKey("banana"));
    expect(groceryKey(" Cherry Tomatoes ")).toBe(groceryKey("cherry tomato"));
    expect(groceryKey("Blueberries")).toBe(groceryKey("blueberry"));
    expect(groceryKey("Green-onions")).toBe(groceryKey("green onion"));
    expect(groceryKey("Eggs")).not.toBe(groceryKey("Eggplant"));
  });

  it("adds bought 'bananas' to the Banana already in the fridge instead of making a new row", () => {
    let state = stateWith([item("Banana", "Produce", 1, "item", 4)]);
    state = addGroceryEntries(state, [{ id: "b", name: "bananas", category: "Produce", reason: "Added by you" }], { [groceryKey("bananas")]: 6 });
    const list = buildGroceryList(state.items, [], state.grocery, today);
    state = setAllGroceriesChecked(state, list, true);
    const { state: after } = finishShopping(state, list, today);
    expect(after.items.map((food) => [food.name, food.quantity, food.unit])).toEqual([["Banana", 7, "count"]]);
  });
});
