import type { Recipe, RecipePhoto } from "./data/catalog";

/** How big a photo is shown: a small square in lists, a banner on recipe cards, or across the top of the recipe popup. */
export type PhotoSize = "thumb" | "card" | "hero";

const UNSPLASH_SIZES: Record<PhotoSize, { width: number; height: number }> = {
  thumb: { width: 120, height: 120 },
  card: { width: 480, height: 240 },
  hero: { width: 1100, height: 520 },
};

// TheMealDB serves its photos at a few fixed sizes.
const MEALDB_SIZES: Record<PhotoSize, string> = { thumb: "/small", card: "/medium", hero: "" };

/** The address of the recipe's photo at this size, or null when it has none (yet). */
export function photoSrc(recipe: Recipe, size: PhotoSize): string | null {
  if (recipe.web?.imageUrl) return `${recipe.web.imageUrl}${MEALDB_SIZES[size]}`;
  if (!recipe.photo) return null;
  const url = new URL(recipe.photo.url);
  const { width, height } = UNSPLASH_SIZES[size];
  // Twice the shown size so photos stay sharp on phone screens.
  url.searchParams.set("w", String(width * 2));
  url.searchParams.set("h", String(height * 2));
  url.searchParams.set("fit", "crop");
  // Crops toward the busiest part of the photo (the food), not just the middle.
  url.searchParams.set("crop", "entropy");
  url.searchParams.set("auto", "format");
  url.searchParams.set("q", "70");
  return url.toString();
}

/** Recipes made by AI or typed in by the user get a photo looked up once; built-in and online recipes already have one. */
export function needsPhoto(recipe: Recipe): boolean {
  return !recipe.web && !recipe.photo;
}

export function isRecipePhoto(value: unknown): value is RecipePhoto {
  const photo = value as Record<string, unknown> | null;
  return (
    typeof photo === "object" &&
    photo !== null &&
    typeof photo.url === "string" &&
    photo.url.startsWith("https://images.unsplash.com/") &&
    typeof photo.credit === "string" &&
    typeof photo.creditUrl === "string" &&
    photo.creditUrl.startsWith("https://")
  );
}

/** Asks Homely's server to find a photo for each recipe name; null where none was found. */
export async function fetchRecipePhotos(names: string[]): Promise<(RecipePhoto | null)[]> {
  const response = await fetch("/api/photos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ names }),
  });
  const json = (await response.json().catch(() => ({}))) as { photos?: unknown[]; error?: string };
  if (!response.ok || !Array.isArray(json.photos)) throw new Error(json.error ?? "Couldn't find photos.");
  return json.photos.map((photo) => (isRecipePhoto(photo) ? photo : null));
}
