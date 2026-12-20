import { describe, expect, it } from "vitest";
import { estimateFood, findFoodGuide, spanText } from "./foodGuide";
import { guessCategory } from "./grocery";

describe("food guide", () => {
  it("knows where common foods belong and how long they keep", () => {
    expect(estimateFood("Flour")).toMatchObject({ category: "Grains", days: 180, unit: "bag", known: true });
    expect(estimateFood("Bananas")).toMatchObject({ category: "Produce", days: 5, unit: "count" });
    expect(estimateFood("Eggs").note).toBe("Eggs: about 4 weeks in the fridge.");
  });

  it("picks the most specific name, so spices aren't taken for vegetables", () => {
    expect(findFoodGuide("Black pepper")?.category).toBe("Condiments");
    expect(findFoodGuide("Red bell pepper")?.category).toBe("Produce");
    expect(findFoodGuide("Cinnamon")?.category).toBe("Condiments");
    expect(findFoodGuide("Coconut milk")?.category).toBe("Condiments");
    expect(findFoodGuide("Peanut butter")?.category).toBe("Condiments");
    expect(findFoodGuide("Eggplant")?.category).toBe("Produce");
    expect(findFoodGuide("Pineapple")?.names).toContain("pineapple");
    expect(guessCategory("black pepper")).toBe("Condiments");
  });

  it("falls back to the category's typical shelf life for foods it doesn't know", () => {
    expect(estimateFood("Dragonfruit", "Other")).toMatchObject({ known: false, category: "Other", days: 30 });
    expect(estimateFood("Mystery leaf", "Produce")).toMatchObject({ known: false, days: 5, note: "Mystery leaf: about 5 days, typical for produce." });
  });

  it("describes spans in words", () => {
    expect(spanText(730)).toBe("2 years");
    expect(spanText(180)).toBe("6 months");
    expect(spanText(28)).toBe("4 weeks");
    expect(spanText(1)).toBe("1 day");
  });
});
