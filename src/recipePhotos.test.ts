import { describe, expect, it } from "vitest";
import { readPhotoRequest, toRecipePhoto } from "../api/photos";
import * as actions from "./actions";
import { RECIPES, type Recipe } from "./data/catalog";
import { EMPTY_STATE } from "./homelyStore";
import { readGeneratedRecipe } from "./recipeLibrary";
import { needsPhoto, photoSrc } from "./recipePhotos";

const photo = { url: "https://images.unsplash.com/photo-123?ixid=abc", credit: "Ana Cook", creditUrl: "https://unsplash.com/@anacook" };
const aiRecipe: Recipe = { ...RECIPES[0], id: "g-1", name: "Thai Peanut Black Bean Rice", photo: undefined };

describe("recipe photos", () => {
  it("gives every built-in recipe a real photo", () => {
    expect(RECIPES.filter((recipe) => !recipe.photo).map((recipe) => recipe.name)).toEqual([]);
  });

  it("asks Unsplash for a cropped photo at the size it's shown, and TheMealDB for its own sizes", () => {
    const src = new URL(photoSrc({ ...aiRecipe, photo }, "card")!);
    expect(src.origin + src.pathname).toBe("https://images.unsplash.com/photo-123");
    expect(Object.fromEntries(src.searchParams)).toMatchObject({ ixid: "abc", w: "960", h: "480", fit: "crop", crop: "entropy" });
    const web = { ...aiRecipe, web: { origin: "Tunisian", cuisineKnown: false, imageUrl: "https://www.themealdb.com/images/x.jpg" } };
    expect(photoSrc(web, "thumb")).toBe("https://www.themealdb.com/images/x.jpg/small");
    expect(photoSrc(aiRecipe, "hero")).toBeNull();
  });

  it("looks up photos only for AI-made and typed-in recipes without one", () => {
    expect(needsPhoto(aiRecipe)).toBe(true);
    expect(needsPhoto({ ...aiRecipe, photo })).toBe(false);
    expect(needsPhoto({ ...aiRecipe, web: { origin: "Tunisian", cuisineKnown: false } })).toBe(false);
  });

  it("saves found photos on the recipes, and survives a reload", () => {
    const state = actions.setRecipePhotos({ ...EMPTY_STATE, generatedRecipes: [aiRecipe] }, { "g-1": photo });
    expect(state.generatedRecipes[0].photo).toEqual(photo);
    expect(actions.setRecipePhotos(state, {})).toBe(state);
    expect(readGeneratedRecipe(JSON.parse(JSON.stringify(state.generatedRecipes[0])))?.photo).toEqual(photo);
    // A saved photo from anywhere but Unsplash's image server is refused.
    expect(readGeneratedRecipe({ ...aiRecipe, photo: { ...photo, url: "http://evil.example/x.jpg" } })).toBeNull();
  });
});

describe("the photos server function", () => {
  it("accepts 1 to 8 recipe names", () => {
    expect(readPhotoRequest({ names: ["  Shakshuka "] })).toEqual(["Shakshuka"]);
    expect(typeof readPhotoRequest({ names: [] })).toBe("string");
    expect(typeof readPhotoRequest({ names: Array(9).fill("Soup") })).toBe("string");
    expect(typeof readPhotoRequest({ names: [""] })).toBe("string");
    expect(typeof readPhotoRequest(null)).toBe("string");
  });

  it("keeps the photo address and photographer from Unsplash's answer", () => {
    const result = { urls: { raw: photo.url }, user: { name: "Ana Cook", links: { html: "https://unsplash.com/@anacook" } } };
    expect(toRecipePhoto(result)).toEqual(photo);
    expect(toRecipePhoto(undefined)).toBeNull();
    expect(toRecipePhoto({ ...result, urls: { raw: "https://elsewhere.example/x.jpg" } })).toBeNull();
  });
});
