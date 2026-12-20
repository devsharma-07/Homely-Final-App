import { describe, expect, it } from "vitest";
import {
  closestCuisine,
  findJsonLdRecipe,
  htmlToText,
  isoDurationMinutes,
  isPublicWebUrl,
  normalizeImported,
  readImportRequest,
  recipeFromJsonLd,
  youtubeVideoId,
} from "../api/import";
import { importedToForm } from "./importClient";
import { buildOwnRecipe } from "./ownRecipe";

const recipeJson = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebPage", name: "Easy pancakes | Good Food" },
    {
      "@type": ["Recipe"],
      name: "Easy pancakes",
      recipeYield: ["12", "12 pancakes"],
      totalTime: "PT30M",
      recipeCategory: "Breakfast",
      nutrition: { calories: "61 calories" },
      recipeIngredient: ["100g plain flour", "2 large eggs", "300ml milk"],
      recipeInstructions: [
        { "@type": "HowToSection", itemListElement: [{ "@type": "HowToStep", text: "Whisk everything to a smooth batter &amp; rest it." }] },
        { "@type": "HowToStep", text: "<p>Fry for 1 minute on each side.</p>" },
      ],
    },
  ],
};
const page = `<html><head><script type="application/ld+json">${JSON.stringify(recipeJson)}</script></head><body>Hi</body></html>`;

describe("reading a recipe page", () => {
  it("finds the recipe data most recipe sites include, however it's nested", () => {
    const node = findJsonLdRecipe(page);
    expect(node?.name).toBe("Easy pancakes");
    expect(recipeFromJsonLd(node!)).toEqual({
      name: "Easy pancakes",
      cuisine: "Breakfast",
      servings: 12,
      minutes: 30,
      calories: 61,
      ingredients: ["100g plain flour", "2 large eggs", "300ml milk"],
      steps: ["Whisk everything to a smooth batter & rest it.", "Fry for 1 minute on each side."],
    });
    expect(findJsonLdRecipe("<html><body>No recipe here</body></html>")).toBeNull();
  });

  it("reads cooking times, cuisines, and page text", () => {
    expect(isoDurationMinutes("PT1H30M")).toBe(90);
    expect(isoDurationMinutes("PT0S")).toBeNull();
    expect(isoDurationMinutes("about an hour")).toBeNull();
    expect(closestCuisine(["Thai", "Dinner"])).toBe("Asian");
    expect(closestCuisine(["Comfort food"])).toBe("American");
    expect(htmlToText("<script>x()</script><h1>Soup</h1><p>Boil &amp; stir.</p>")).toBe("Soup\nBoil & stir.");
  });

  it("tidies what comes back: numbering removed, ranges checked", () => {
    const tidy = normalizeImported({ name: " Soup ", cuisine: "American", servings: 400, minutes: 25.4, calories: 5, ingredients: ["1 onion", " "], steps: ["1. Chop.", "Step 2: Boil."] });
    expect(tidy).toEqual({ name: "Soup", cuisine: "American", servings: null, minutes: 25, calories: null, ingredients: ["1 onion"], steps: ["Chop.", "Boil."] });
  });
});

describe("checking what to import", () => {
  it("only fetches public websites", () => {
    expect(isPublicWebUrl("https://www.bbcgoodfood.com/recipes/easy-pancakes")).toBe(true);
    for (const url of ["http://localhost:5173/api", "http://192.168.1.1/admin", "http://[::1]/", "file:///etc/passwd", "https://router.local/", "not a link"]) {
      expect(isPublicWebUrl(url)).toBe(false);
    }
  });

  it("reads YouTube links in all their forms, and nothing else", () => {
    expect(youtubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10")).toBe("dQw4w9WgXcQ");
    expect(youtubeVideoId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeVideoId("https://m.youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeVideoId("https://www.tiktok.com/@chef/video/123")).toBeNull();
  });

  it("explains what's wrong with a request", () => {
    expect(readImportRequest({ kind: "website", url: "https://example.com/soup" })).toEqual({ kind: "website", url: "https://example.com/soup" });
    expect(readImportRequest({ kind: "video", url: "https://www.tiktok.com/@chef/video/123" })).toMatch(/YouTube videos only/);
    expect(readImportRequest({ kind: "website", url: "" })).toMatch(/Paste a link/);
    expect(readImportRequest({ kind: "photo", image: "abc", mediaType: "image/gif" })).toMatch(/JPEG, PNG, or WebP/);
  });
});

describe("filling in the form from an import", () => {
  it("fills every field, and the filled form saves as a recipe", () => {
    const form = importedToForm(recipeFromJsonLd(findJsonLdRecipe(page)!)!);
    expect(form).toMatchObject({ name: "Easy pancakes", cuisine: "Breakfast", servings: "12", minutes: "30", calories: "61" });
    const result = buildOwnRecipe(form, "u-pancakes");
    expect("recipe" in result && result.recipe.ingredients).toEqual(["plain flour", "large eggs", "milk"]);
  });

  it("keeps the form's defaults where the recipe didn't say", () => {
    const form = importedToForm({ name: "Toast", cuisine: "Breakfast", servings: null, minutes: null, calories: null, ingredients: ["bread"], steps: ["Toast it."] });
    expect(form).toMatchObject({ servings: "2", minutes: "30", calories: "" });
  });
});
