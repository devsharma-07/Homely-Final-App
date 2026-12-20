import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "./homelyStore";
import { scoreRecipes } from "./recommend";
import { allergensFor, dietTagsFor, lookUpUntil, mealToRecipe, relatedIngredients, stepsFrom } from "./webRecipes";

afterEach(() => vi.unstubAllGlobals());

const leblebi = {
  idMeal: "52939",
  strMeal: "Leblebi Soup",
  strCategory: "Vegetarian",
  strArea: "Tunisian",
  strInstructions: "STEP 1\r\nHeat the oil in a large pot.\r\nSTEP 2\r\nAdd the chickpeas and stock, about 20 minutes.",
  strMealThumb: "https://www.themealdb.com/images/media/meals/x2fw9e1560460636.jpg",
  strYoutube: "https://www.youtube.com/watch?v=BgRifcCwinY",
  strIngredient1: "Chickpeas",
  strMeasure1: "250g",
  strIngredient2: "Vegetable Stock",
  strMeasure2: "1.5L",
  strIngredient3: "Eggs",
  strMeasure3: "4",
  strIngredient4: "",
  strMeasure4: " ",
};

describe("recipes from the web", () => {
  it("becomes a Homely recipe with amounts, steps, a photo, and a video", () => {
    const recipe = mealToRecipe(leblebi);
    expect(recipe).toMatchObject({
      id: "w-52939",
      name: "Leblebi Soup",
      cuisine: "Mediterranean",
      ingredients: ["chickpeas", "vegetable stock", "eggs"],
      mainIngredients: ["chickpeas", "vegetable stock"],
      amounts: { chickpeas: "250g", "vegetable stock": "1.5L", eggs: "4" },
      steps: ["Heat the oil in a large pot.", "Add the chickpeas and stock, about 20 minutes."],
      tags: ["vegetarian"],
      allergens: ["eggs"],
      web: { origin: "Tunisian", cuisineKnown: true, videoUrl: "https://www.youtube.com/watch?v=BgRifcCwinY" },
    });
  });

  it("only calls a dish vegetarian or vegan when nothing in it rules that out", () => {
    expect(dietTagsFor(["chickpeas", "onion"])).toEqual(["vegan", "vegetarian"]);
    expect(dietTagsFor(["pasta", "parmesan cheese"])).toEqual(["vegetarian"]);
    expect(dietTagsFor(["rice", "king prawns"])).toEqual(["pescatarian"]);
    expect(dietTagsFor(["onion", "chicken stock"])).toEqual(["omnivore"]);
    expect(allergensFor(["plain flour", "butter", "peanut butter"])).toEqual(["dairy", "gluten", "nuts"]);
  });

  it("is hidden from people whose diet it doesn't fit", () => {
    const stew = mealToRecipe({ ...leblebi, idMeal: "1", strMeal: "Beef Stew", strIngredient3: "Beef" });
    const vegetarian = { ...DEFAULT_SETTINGS, diet: "Vegetarian" as const };
    expect(scoreRecipes([], vegetarian, new Date(), [stew, mealToRecipe(leblebi)]).map((recipe) => recipe.name)).toEqual(["Leblebi Soup"]);
  });

  it("splits a single paragraph of instructions into steps", () => {
    expect(stepsFrom("Boil the pasta. Drain it well. Toss with sauce.")).toEqual(["Boil the pasta.", "Drain it well.", "Toss with sauce."]);
  });
});

describe("finding more online recipes", () => {
  it("searches related ingredients too, exact match first, skipping ones that aren't that food", () => {
    const names = ["Basmati Rice", "Rice", "Rice Vinegar", "Jasmine Rice", "Egg Plants", "Eggs", "Free-range Egg, Beaten", "Licorice"];
    expect(relatedIngredients(names, "rice")).toEqual(["Rice", "Basmati Rice", "Jasmine Rice"]);
    expect(relatedIngredients(names, "eggs")).toEqual(["Eggs", "Free-range Egg, Beaten"]);
  });

  it("splits a search of several words on spaces, not on the letter s", () => {
    // This used to look for "chicken brea" and "t", which matched nothing.
    expect(relatedIngredients(["Chicken", "Chicken Breast", "Beef"], "chicken breast")).toEqual(["Chicken Breast"]);
  });

  it("keeps looking up recipes until it has a page the user can see", async () => {
    // Every third meal is vegetarian; the rest have chicken.
    const lookUp = vi.fn(async (input: RequestInfo | URL) => {
      const id = Number(String(input).split("i=")[1]);
      const meal = { ...leblebi, idMeal: String(id), strMeal: `Rice dish ${id}`, strIngredient3: id % 3 === 0 ? "Eggs" : "Chicken" };
      return new Response(JSON.stringify({ meals: [meal] }), { status: 200 });
    });
    vi.stubGlobal("fetch", lookUp);
    const ids = Array.from({ length: 60 }, (_, index) => String(index + 1));
    const vegetarianOnly = (recipe: { tags: string[] }) => recipe.tags.includes("vegetarian");

    const page = await lookUpUntil(ids, vegetarianOnly, 10);
    expect(page.recipes.filter(vegetarianOnly).length).toBeGreaterThanOrEqual(10);
    expect(page.moreIds.length).toBe(60 - page.recipes.length);
    // It stops after 40 lookups, even if it hasn't found enough.
    await lookUpUntil(ids, () => false, 10);
    expect(lookUp).toHaveBeenCalledTimes(page.recipes.length + 40);
  });
});
