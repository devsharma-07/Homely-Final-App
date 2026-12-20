import { describe, expect, it } from "vitest";
import { formatInUnit, parseAmount, toBase } from "./amounts";
import { RECIPES } from "./data/catalog";
import { DEFAULT_SETTINGS } from "./homelyStore";
import { scoreRecipes, shortfall } from "./recommend";
import { adjustStock, amountLeftText, hasSome, levelOf, setLevel, setPackageSize, stockKind, takeFromItem } from "./stock";
import type { FridgeItem } from "./types";

const today = new Date(2026, 10, 26, 12);

function item(name: string, quantity: number, unit: string, extra: Partial<FridgeItem> = {}): FridgeItem {
  return { id: name, name, category: "Other", quantity, unit, expiry: "2027-06-01", addedAt: today.toISOString(), ...extra };
}

describe("reading recipe amounts", () => {
  it("reads numbers, fractions, and units, preferring a weight in brackets", () => {
    expect(parseAmount("½ cup")).toEqual({ value: 0.5, unit: "cup" });
    expect(parseAmount("1½ cups, uncooked")).toEqual({ value: 1.5, unit: "cup" });
    expect(parseAmount("1 1/2 tablespoons")).toEqual({ value: 1.5, unit: "tbsp" });
    expect(parseAmount("3/4 cup")).toEqual({ value: 0.75, unit: "cup" });
    expect(parseAmount("1 can (15 oz)")).toEqual({ value: 15, unit: "oz" });
    expect(parseAmount("2 fillets (about 300 g)")).toEqual({ value: 300, unit: "g" });
    expect(parseAmount("3")).toEqual({ value: 3, unit: null });
    expect(parseAmount("1 large")).toEqual({ value: 1, unit: null });
    expect(parseAmount("3 cloves")).toEqual({ value: 3, unit: "clove" });
    expect(parseAmount("a pinch")).toBeNull();
  });

  it("converts between units, using density for cups of flour", () => {
    expect(toBase({ value: 1, unit: "lb" }, "g", 1)).toBeCloseTo(453.6);
    expect(toBase({ value: 1, unit: "cup" }, "g", 0.53)).toBeCloseTo(127.2);
    expect(toBase({ value: 2, unit: null }, "g", 1)).toBeNull();
    expect(formatInUnit(1600, "kg")).toBe("1.6 kg");
    expect(formatInUnit(720, "cup")).toBe("3 cups");
  });
});

describe("counted food and packages", () => {
  it("counts bananas and eggs by the piece, and keeps flour, pepper, and milk as packages", () => {
    expect(stockKind(item("Bananas", 3, "count"))).toBe("count");
    expect(stockKind(item("Eggs", 1, "dozen"))).toBe("count");
    expect(stockKind(item("Flour", 1, "bag"))).toBe("package");
    expect(stockKind(item("Black pepper", 1, "item"))).toBe("package");
    expect(stockKind(item("Milk", 1, "carton"))).toBe("package");
  });

  it("works out what's left in a package with a size, and its level", () => {
    const flour = setPackageSize(item("Flour", 1, "bag"), { amount: 2, unit: "kg" });
    expect(amountLeftText(flour)).toBe("About 2 kg left");
    expect(levelOf(flour)).toBe("full");
    // A recipe's 2 cups of flour (about 254 g) comes out.
    const { item: baked } = takeFromItem(flour, "flour", "2 cups");
    expect(baked.amountLeft).toBeCloseTo(1745.6);
    expect(amountLeftText(baked)).toBe("About 1.7 kg left");
    expect(levelOf(setLevel(baked, "low"))).toBe("low");
    expect(amountLeftText(setLevel(baked, "half"))).toBe("About 1 kg left");
  });

  it("leaves a package with no size alone when cooking, and goes by the level you set", () => {
    const pepper = item("Black pepper", 1, "jar");
    expect(takeFromItem(pepper, "black pepper", "1 tsp")).toEqual({ item: pepper, changed: false });
    expect(levelOf(pepper)).toBe("full");
    const empty = setLevel(pepper, "empty");
    expect(hasSome(empty)).toBe(false);
    expect(levelOf(adjustStock(empty, 1))).toBe("full");
  });

  it("takes the pieces a recipe names from counted food, turning a dozen into pieces", () => {
    expect(takeFromItem(item("Eggs", 1, "dozen"), "eggs", "3").item).toMatchObject({ quantity: 9, unit: "count" });
    expect(takeFromItem(item("Garlic", 2, "count"), "garlic", "3 cloves").item.quantity).toBe(1.7);
    // No amount it can read: one piece.
    expect(takeFromItem(item("Broccoli", 2, "count"), "broccoli", "2 cups florets").item.quantity).toBe(1);
  });

  it("drops a used-up package from the count of packages", () => {
    const rice = setPackageSize(item("Rice", 2, "bag"), { amount: 500, unit: "g" });
    const { item: after } = takeFromItem(rice, "rice", "700 g");
    expect(after).toMatchObject({ quantity: 1, amountLeft: 300 });
  });
});

describe("enough to cook", () => {
  it("flags a recipe that needs more than you have", () => {
    const eggs = item("Eggs", 2, "count", { category: "Protein" });
    expect(shortfall([eggs], "eggs", "3")).toEqual({ ingredient: "eggs", have: "2", need: "3" });
    expect(shortfall([{ ...eggs, quantity: 3 }], "eggs", "3")).toBeNull();
    // A bag with no size: Homely can't tell, so it counts as enough.
    expect(shortfall([item("Oats", 1, "bag")], "oats", "½ cup")).toBeNull();

    const pancakes = RECIPES.find((recipe) => recipe.name === "Banana Oat Pancakes")!;
    const [scored] = scoreRecipes([eggs, item("Banana", 2, "count"), item("Oats", 1, "bag")], DEFAULT_SETTINGS, today, [pancakes]);
    expect(scored.missing).toEqual([]);
    const [omelette] = scoreRecipes([eggs], DEFAULT_SETTINGS, today, [RECIPES.find((recipe) => recipe.name === "Veggie Omelette")!]);
    expect(omelette.short).toEqual([{ ingredient: "eggs", have: "2", need: "3" }]);
    expect(omelette.missing).toContain("eggs");
  });
});
