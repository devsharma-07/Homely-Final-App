import { describe, expect, it } from "vitest";
import { MAX_FRIDGE_PHOTOS, normalizeScanResult, readScanRequest, CATEGORIES as SERVER_CATEGORIES, validateScanRequest } from "../api/scan";
import { addDays, daysUntil, expiryStatus } from "./expiry";
import { updateItem } from "./actions";
import { expiryExplanation, expiryTag } from "./expirySource";
import { DEFAULT_SETTINGS, EMPTY_STATE, loadState, saveState, sortByExpiry, type HomelyState } from "./homelyStore";
import { haveIngredientInFridge, isTapWater, itemMatchesIngredient, scoreRecipes, shoppingSuggestions } from "./recommend";
import { autoGroceryItems } from "./grocery";
import { RECIPES } from "./data/catalog";
import { draftProblem, draftsToFridgeItems, scannedToDrafts, setDraftExpiry } from "./review";
import { DAILY_SCAN_LIMIT, recordScan, scansLeftToday } from "./scanLimit";
import { CATEGORIES, type FridgeItem } from "./types";

const today = new Date(2026, 9, 13); // Oct 13, 2026, local time

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

function item(overrides: Partial<FridgeItem>): FridgeItem {
  return {
    id: crypto.randomUUID(),
    name: "Milk",
    category: "Dairy",
    quantity: 1,
    unit: "gallon",
    expiry: "2026-10-20",
    addedAt: today.toISOString(),
    ...overrides,
  };
}

describe("expiry dates", () => {
  it("adds shelf life days across a month boundary", () => {
    expect(addDays(today, 20)).toBe("2026-11-02");
  });

  it("counts days until a date, negative once it has passed", () => {
    expect(daysUntil("2026-10-16", today)).toBe(3);
    expect(daysUntil("2026-10-13", today)).toBe(0);
    expect(daysUntil("2026-10-11", today)).toBe(-2);
  });

  it("labels items by urgency", () => {
    expect(expiryStatus(-2)).toEqual({ level: "expired", label: "Expired 2 days ago" });
    expect(expiryStatus(0)).toEqual({ level: "expired", label: "Expires today" });
    expect(expiryStatus(2).level).toBe("soon");
    expect(expiryStatus(10)).toEqual({ level: "ok", label: "10 days left" });
    expect(expiryStatus(365).label).toBe("12 months left");
  });
});

describe("saving", () => {
  it("survives a save and reload", () => {
    const storage = memoryStorage();
    const state: HomelyState = {
      items: [item({ name: "Eggs" }), item({ name: "Spinach" })],
      settings: { ...DEFAULT_SETTINGS, diet: "Vegetarian", allergies: ["nuts"], cuisines: ["Mexican"], favoriteFoods: ["avocado"] },
      onboarded: true,
      cookLog: [{ id: "m1", recipeId: "r2", cookedAt: today.toISOString(), servingsEaten: 0.5, cooked: true }],
      grocery: {
        added: [{ id: "g1", name: "Coffee", category: "Drinks", reason: "Added by you" }],
        checked: ["coffee"],
        hiddenUntil: { milk: "2026-10-20" },
        amounts: { coffee: 2 },
      },
      shopAlertSnoozedUntil: "2026-10-14",
      favorites: ["r2", "g-1"],
      recentlyViewed: ["g-1", "r5"],
      folders: [{ id: "f1", name: "Breakfast", recipeIds: ["r2"] }],
      mealPlan: [{ id: "p1", date: "2026-10-15", slot: "dinner", recipeId: "r2", reason: "Uses spinach before it expires" }],
      generatedRecipes: [
        {
          id: "g-1", name: "Lemon Garlic Pasta", emoji: "🍝", cuisine: "Italian", ingredients: ["pasta", "lemon", "garlic"],
          tags: ["vegetarian"], goalTags: [], allergens: ["gluten"], calories: 450, time: 20, servings: 2,
          steps: ["Boil pasta, about 10 minutes.", "Toss with lemon and garlic."],
          nutrition: { protein: 14, carbs: 70, fat: 13, fiber: 4, sugar: 3 },
        },
      ],
      cooking: {
        recipeId: "r15",
        stepIndex: 2,
        timers: [{ stepIndex: 1, endsAt: "2026-10-13T12:10:00.000Z", durationSeconds: 600, alerted: false }],
      },
    };
    expect(saveState(state, storage)).toBe(true);
    expect(loadState(storage)).toEqual(state);
  });

  it("keeps the one goal saved before several goals could be picked, and never ends up with none", () => {
    const storage = memoryStorage();
    storage.setItem("larder.v1", JSON.stringify({ settings: { goal: "Reduce Sugar" } }));
    expect(loadState(storage).settings.goals).toEqual(["Reduce Sugar"]);
    storage.setItem("larder.v1", JSON.stringify({ settings: { goals: ["Muscle Gain", "Nonsense", "Muscle Gain", "Weight Loss"] } }));
    expect(loadState(storage).settings.goals).toEqual(["Muscle Gain", "Weight Loss"]);
    storage.setItem("larder.v1", JSON.stringify({ settings: { goals: [] } }));
    expect(loadState(storage).settings.goals).toEqual(DEFAULT_SETTINGS.goals);
  });

  it("starts fresh instead of crashing on corrupt data", () => {
    const storage = memoryStorage();
    storage.setItem("larder.v1", "{not json");
    expect(loadState(storage)).toEqual(EMPTY_STATE);
  });

  it("remembers where each expiry date came from", () => {
    const storage = memoryStorage();
    const scanned = item({ name: "Berries", expirySource: "scan", expiryNote: "Fresh berries: about 5 days refrigerated" });
    const typed = item({ name: "Yogurt", expirySource: "manual" });
    saveState({ ...EMPTY_STATE, items: [scanned, typed] }, storage);
    expect(loadState(storage).items).toEqual([scanned, typed]);
  });

  it("still loads items saved before date sources were tracked, and says so", () => {
    const storage = memoryStorage();
    const old = item({ name: "Butter" });
    storage.setItem("larder.v1", JSON.stringify({ items: [old, { ...old, id: "bad", expirySource: "guess" }] }));
    const [loaded, invalidSource] = loadState(storage).items;
    expect(loaded).toEqual(old);
    expect(invalidSource.expirySource).toBeUndefined();
    expect(expiryTag(loaded)).toBeNull();
    expect(expiryExplanation(loaded)).toBe("Added before Homely kept track of where dates come from.");
  });

  it("switches an estimated date to 'Set by you' when you change it, but not when you only change quantity", () => {
    const scanned = item({ id: "m", name: "Milk", expirySource: "scan", expiryNote: "Milk: about 7 days" });
    const state = { ...EMPTY_STATE, items: [scanned] };
    const quantityOnly = updateItem(state, { ...scanned, quantity: 2 }).items[0];
    expect(quantityOnly).toMatchObject({ quantity: 2, expirySource: "scan", expiryNote: "Milk: about 7 days" });
    const redated = updateItem(state, { ...scanned, expiry: "2026-10-30" }).items[0];
    expect(redated).toMatchObject({ expiry: "2026-10-30", expirySource: "manual" });
    expect(redated.expiryNote).toBeUndefined();
    expect(expiryTag(redated)).toBe("Set by you");
  });

  it("loads data saved before grocery planning existed", () => {
    const storage = memoryStorage();
    const good = item({ name: "Butter" });
    storage.setItem("larder.v1", JSON.stringify({ items: [good], settings: { diet: "Vegan" }, onboarded: true }));
    expect(loadState(storage)).toEqual({ ...EMPTY_STATE, items: [good], settings: { ...DEFAULT_SETTINGS, diet: "Vegan" }, onboarded: true });
  });

  it("drops malformed items and invalid settings but keeps the rest", () => {
    const storage = memoryStorage();
    const good = item({ name: "Butter" });
    storage.setItem(
      "larder.v1",
      JSON.stringify({ items: [good, { name: "no id" }, null], settings: { diet: "Carnivore", calorieGoal: 2500 }, onboarded: true }),
    );
    expect(loadState(storage)).toEqual({ ...EMPTY_STATE, items: [good], settings: { ...DEFAULT_SETTINGS, calorieGoal: 2500 }, onboarded: true });
  });

  it("sorts soonest-expiring first", () => {
    const sorted = sortByExpiry([
      item({ name: "Rice", expiry: "2027-04-01" }),
      item({ name: "Berries", expiry: "2026-10-15" }),
      item({ name: "Milk", expiry: "2026-10-20" }),
    ]);
    expect(sorted.map((sortedItem) => sortedItem.name)).toEqual(["Berries", "Milk", "Rice"]);
  });
});

describe("recipe matching", () => {
  it("matches scanned names to recipe ingredients, ignoring plurals and extra words", () => {
    expect(itemMatchesIngredient("Large Brown Eggs", "eggs")).toBe(true);
    expect(itemMatchesIngredient("Plain Greek Yogurt", "greek yogurt")).toBe(true);
    expect(itemMatchesIngredient("Roma tomatoes", "tomato")).toBe(true);
    expect(itemMatchesIngredient("Cheddar", "cheddar cheese")).toBe(false);
    expect(itemMatchesIngredient("Eggplant", "eggs")).toBe(false);
  });

  it("ranks recipes you can fully make first, counts expired food but flags it, and ignores used-up food", () => {
    const items = [
      item({ name: "Greek yogurt", category: "Dairy" }),
      item({ name: "Bananas", category: "Produce" }),
      item({ name: "Rolled oats", category: "Grains" }),
      item({ name: "Honey", category: "Condiments" }),
      item({ name: "Milk", expiry: "2026-10-01" }),
      item({ name: "Eggs", quantity: 0 }),
    ];
    const [best] = scoreRecipes(items, DEFAULT_SETTINGS, today);
    expect(best.name).toBe("Greek Yogurt Parfait");
    expect(best.missing).toEqual([]);
    const scored = scoreRecipes(items, DEFAULT_SETTINGS, today);
    // Expired milk still counts, flagged to check it first.
    const oats = scored.find((recipe) => recipe.name === "Overnight Oats")!;
    expect(oats.missing).toEqual([]);
    expect(oats.expired).toEqual([{ ingredient: "milk", itemName: "Milk", daysAgo: expect.any(Number) }]);
    expect(oats.expired[0].daysAgo).toBeGreaterThan(0);
    // An empty carton of eggs doesn't count.
    expect(scored.find((recipe) => recipe.name === "Veggie Omelette")!.missing).toContain("eggs");
    // Fresh food isn't flagged.
    expect(scored.find((recipe) => recipe.name === "Greek Yogurt Parfait")!.expired).toEqual([]);
    // The grocery list still treats expired food as something to replace.
    expect(autoGroceryItems(items, [], today).map((entry) => [entry.name, entry.reason])).toContainEqual(["Milk", "Expired"]);
  });

  it("never lists plain water as missing or as something to buy, but still counts sparkling water", () => {
    expect(["water", "Water", "cold water", "boiling water", "warm tap water"].every(isTapWater)).toBe(true);
    expect(["sparkling water", "coconut water", "water chestnuts", "rose water"].some(isTapWater)).toBe(false);
    const soup = { ...RECIPES[0], id: "g-soup", ingredients: ["water", "lentils"] };
    const [scored] = scoreRecipes([item({ name: "Lentils", category: "Protein" })], DEFAULT_SETTINGS, today, [soup]);
    expect(scored.missing).toEqual([]);
    expect(scored.matchPercent).toBe(100);
    expect(scored.usesExpiringSoon).toBe(false);
    expect(haveIngredientInFridge([], "cold water", today)).toBe(true);
    expect(haveIngredientInFridge([], "sparkling water", today)).toBe(false);
  });

  it("leaves out recipes that break your diet or allergies", () => {
    const vegan = scoreRecipes([], { ...DEFAULT_SETTINGS, diet: "Vegan" }, today);
    expect(vegan.every((recipe) => recipe.tags.includes("vegan"))).toBe(true);
    expect(vegan.map((recipe) => recipe.name)).toContain("Lentil & Vegetable Soup");
    expect(vegan.map((recipe) => recipe.name)).not.toContain("Veggie Omelette");
    const noDairy = scoreRecipes([], { ...DEFAULT_SETTINGS, allergies: ["dairy"] }, today);
    expect(noDairy.every((recipe) => !recipe.allergens.includes("dairy"))).toBe(true);
  });

  it("suggests goal-based groceries you don't have and aren't allergic to", () => {
    const settings = { ...DEFAULT_SETTINGS, goals: ["Increase Protein" as const], allergies: ["nuts" as const] };
    const lentils = [item({ name: "Lentils", category: "Protein" })];
    expect(shoppingSuggestions(lentils, settings, today).map((pick) => pick.name)).toEqual(["Salmon Fillet", "Turkey Slices"]);
    // With two goals, both goals' picks show, each once.
    const twoGoals = shoppingSuggestions(lentils, { ...settings, goals: ["Increase Protein", "Weight Loss"] }, today);
    expect(twoGoals.map((pick) => pick.name)).toEqual(["Salmon Fillet", "Turkey Slices", "Mixed Greens", "Blueberries", "Sparkling Water"]);
  });
});

describe("reviewing scanned items", () => {
  it("turns shelf life into a use-by date and saves where it came from", () => {
    const drafts = scannedToDrafts(
      [{ name: "Strawberries", category: "Produce", quantity: 1, unit: "box", shelfLifeDays: 5, shelfLifeNote: "Fresh berries: about 5 days refrigerated" }],
      today,
    );
    expect(drafts[0].expiry).toBe("2026-10-18");
    const [saved] = draftsToFridgeItems(drafts, today);
    expect(saved).toMatchObject({
      name: "Strawberries",
      expiry: "2026-10-18",
      unit: "box",
      expirySource: "scan",
      expiryNote: "Fresh berries: about 5 days refrigerated",
    });
    expect(expiryTag(saved)).toBe("Estimated");
    expect(expiryExplanation(saved)).toContain("Fresh berries: about 5 days refrigerated.");
  });

  it("marks a date changed on the review screen as set by you", () => {
    const [draft] = scannedToDrafts([{ name: "Milk", category: "Dairy", quantity: 1, unit: "gallon", shelfLifeDays: 7, shelfLifeNote: "Milk: about 7 days" }], today);
    const [saved] = draftsToFridgeItems([setDraftExpiry(draft, "2026-10-25")], today);
    expect(saved.expirySource).toBe("manual");
    expect(saved.expiryNote).toBeUndefined();
    expect(expiryTag(saved)).toBe("Set by you");
  });

  it("refuses to save an item with no name or a zero quantity", () => {
    const [draft] = scannedToDrafts([{ name: "Eggs", category: "Protein", quantity: 12, unit: "count", shelfLifeDays: 28, shelfLifeNote: "" }], today);
    expect(draftProblem(draft)).toBeNull();
    expect(draftProblem({ ...draft, name: "  " })).toBe("Add a name");
    expect(draftProblem({ ...draft, quantity: 0 })).toBe("Quantity must be more than 0");
    expect(draftProblem({ ...draft, quantity: NaN })).toBe("Quantity must be more than 0");
  });
});

describe("daily scan limit", () => {
  it("counts down from the limit and stops at zero", () => {
    const storage = memoryStorage();
    expect(scansLeftToday(today, storage)).toBe(DAILY_SCAN_LIMIT);
    for (let i = 0; i < DAILY_SCAN_LIMIT + 2; i++) recordScan(today, storage);
    expect(scansLeftToday(today, storage)).toBe(0);
  });

  it("resets the next day", () => {
    const storage = memoryStorage();
    recordScan(today, storage);
    recordScan(today, storage);
    expect(scansLeftToday(today, storage)).toBe(DAILY_SCAN_LIMIT - 2);
    expect(scansLeftToday(new Date(2026, 9, 14), storage)).toBe(DAILY_SCAN_LIMIT);
  });
});

describe("scan API", () => {
  it("uses the same categories as the app", () => {
    expect([...SERVER_CATEGORIES]).toEqual([...CATEGORIES]);
  });

  it("rejects requests without a usable image", () => {
    expect(validateScanRequest(null)).toBe("Request body must be JSON.");
    expect(validateScanRequest({ image: "", mediaType: "image/jpeg" })).toBe("No image was sent.");
    expect(validateScanRequest({ image: "abc", mediaType: "image/gif" })).toMatch(/Unsupported image type/);
    expect(validateScanRequest({ image: "abc", mediaType: "image/jpeg" })).toBeNull();
  });

  it("takes several photos for a fridge scan, within limits, with the names already logged", () => {
    const photo = { image: "abc", mediaType: "image/jpeg" };
    expect(readScanRequest({ mode: "fridge", images: [] })).toBe("No photos were sent.");
    expect(readScanRequest({ mode: "fridge", images: Array(MAX_FRIDGE_PHOTOS + 1).fill(photo) })).toMatch(/at most 8 photos/);
    expect(readScanRequest({ mode: "fridge", images: [photo, { image: "abc", mediaType: "image/gif" }] })).toMatch(/Unsupported image type/);
    expect(readScanRequest({ mode: "fridge", images: [photo, photo], known: ["  Eggs ", "", 42, "Milk"] })).toEqual({
      mode: "fridge",
      images: [photo, photo],
      known: ["Eggs", "Milk"],
    });
  });

  it("cleans up the model's output", () => {
    const result = normalizeScanResult({
      photoKind: "receipt",
      items: [
        { name: "  Whole milk ", category: "Dairy", quantity: 1, unit: "gallon", shelfLifeDays: 7.4, shelfLifeNote: " Milk: about 7 days refrigerated " },
        { name: "   ", category: "Other", quantity: 1, unit: "count", shelfLifeDays: 3, shelfLifeNote: "" },
        { name: "Honey", category: "Condiments", quantity: -2, unit: "", shelfLifeDays: 99999, shelfLifeNote: "x".repeat(300) },
      ],
    });
    expect(result.items).toEqual([
      { name: "Whole milk", category: "Dairy", quantity: 1, unit: "gallon", shelfLifeDays: 7, shelfLifeNote: "Milk: about 7 days refrigerated" },
      { name: "Honey", category: "Condiments", quantity: 1, unit: "count", shelfLifeDays: 730, shelfLifeNote: "x".repeat(120) },
    ]);
  });
});
