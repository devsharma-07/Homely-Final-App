import { describe, expect, it } from "vitest";
import { cleanPicks, readFolderPicksRequest } from "../api/folder-picks";
import { RECIPES } from "./data/catalog";
import { cachedFits, localThemeFits, rankSuggestions, saveFits } from "./folderPicks";
import { DEFAULT_SETTINGS } from "./homelyStore";
import { scoreRecipes } from "./recommend";
import type { FridgeItem } from "./types";

const today = new Date(2026, 10, 26);
const fridge: FridgeItem[] = [
  { id: "1", name: "Oats", category: "Grains", quantity: 1, unit: "bag", expiry: "2027-03-01", addedAt: today.toISOString() },
  { id: "2", name: "Banana", category: "Produce", quantity: 3, unit: "count", expiry: "2026-11-30", addedAt: today.toISOString() },
];
const scored = scoreRecipes(fridge, DEFAULT_SETTINGS, today, RECIPES);
const byName = (name: string) => RECIPES.find((recipe) => recipe.name === name)!;

/** Storage that lives only for one test. */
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

describe("Recipes to add", () => {
  it("ranks by theme fit and what's in stock, and leaves out poor fits", () => {
    const pancakes = byName("Banana Oat Pancakes");
    const omelette = byName("Veggie Omelette");
    const salmon = byName("Garlic Butter Salmon");
    const ranked = rankSuggestions(
      scored,
      [
        { id: omelette.id, fit: 90, reason: "Warm breakfast" },
        { id: pancakes.id, fit: 80, reason: "Sweet mornings" },
        { id: salmon.id, fit: 20, reason: "Dinner" },
        { id: "not-a-recipe", fit: 100, reason: "Made up" },
      ],
      DEFAULT_SETTINGS,
      "ai",
    );
    // The pancakes fit a little less, but most of them is already in the fridge.
    expect(ranked.map((pick) => pick.recipe.name)).toEqual(["Banana Oat Pancakes", "Veggie Omelette"]);
    expect(ranked[0].reason).toBe("Sweet mornings");
  });

  it("matches words in the folder's name and description when the AI isn't available", () => {
    const fits = localThemeFits({ name: "Brunch", description: "Things with banana" }, [], RECIPES);
    const fitOf = (name: string) => fits.find((fit) => fit.id === byName(name).id)!;
    expect(fitOf("Banana Oat Pancakes").fit).toBeGreaterThanOrEqual(80);
    expect(fitOf("Overnight Oats").fit).toBeGreaterThan(0);
    expect(fitOf("Garlic Butter Salmon").fit).toBe(0);
    // Like recipes already in the folder.
    const similar = localThemeFits({ name: "Weeknights" }, [byName("Chicken Stir Fry")], RECIPES);
    expect(similar.find((fit) => fit.id === byName("Tofu Teriyaki Bowl").id)!.reason).toBe("More Asian, like this folder");
  });

  it("saves the AI's picks per folder theme, and asks again only when new recipes appear", () => {
    const storage = memoryStorage();
    const theme = { name: "Christmas", description: "Family dinner" };
    expect(cachedFits(theme, ["r1"], storage)).toBeNull();
    saveFits(theme, [{ id: "r1", fit: 70, reason: "Festive" }], ["r1", "r2"], storage);
    expect(cachedFits({ name: " christmas ", description: "Family dinner" }, ["r1"], storage)).toEqual([{ id: "r1", fit: 70, reason: "Festive" }]);
    expect(cachedFits(theme, ["r1", "r9"], storage)).toBeNull();
    expect(cachedFits({ name: "Christmas", description: "Brunch" }, ["r1"], storage)).toBeNull();
  });

  it("checks what the server is sent, and keeps only real, unrepeated picks from the AI", () => {
    const candidate = { id: "r1", name: "Parfait", cuisine: "Breakfast", tags: ["vegetarian"], ingredients: ["yogurt"] };
    expect(readFolderPicksRequest({ name: "  ", inFolder: [], candidates: [candidate] })).toBe("The folder needs a name.");
    expect(readFolderPicksRequest({ name: "Brunch", inFolder: [], candidates: [] })).toMatch(/Send 1 to 80/);
    expect(readFolderPicksRequest({ name: "Brunch", inFolder: [], candidates: [{ id: "r1" }] })).toBe("A recipe to choose from is malformed.");
    expect(readFolderPicksRequest({ name: "Brunch", inFolder: [], candidates: [candidate] })).toMatchObject({ name: "Brunch", description: "" });

    const picks = cleanPicks(
      {
        picks: [
          { id: "r1", fit: 140, reason: "light and sweet." },
          { id: "r1", fit: 50, reason: "Again" },
          { id: "zzz", fit: 90, reason: "Not offered" },
        ],
      },
      new Set(["r1"]),
    );
    expect(picks).toEqual([{ id: "r1", fit: 100, reason: "Light and sweet" }]);
  });
});
