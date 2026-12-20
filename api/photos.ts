import { jsonResponse } from "./_gemini.js";

// Vercel serverless function: POST /api/photos
// Body: { names: string[] } (recipe names). Returns: { photos: (RecipePhoto | null)[] } in the same order, or { error }.
// Finds a real photo of each dish on Unsplash, so AI-made and typed-in recipes look like real food.

const MAX_NAMES = 8;
const MAX_NAME_LENGTH = 100;
const SEARCH_TIMEOUT_MS = 8_000;

/** Keep in sync with RecipePhoto in src/data/catalog.ts. */
export interface RecipePhoto {
  url: string;
  credit: string;
  creditUrl: string;
}

interface UnsplashResult {
  urls?: { raw?: unknown };
  user?: { name?: unknown; links?: { html?: unknown } };
}

/** Checks the request body; returns the cleaned names, or an error message. */
export function readPhotoRequest(body: unknown): string[] | string {
  const names = (body as { names?: unknown } | null)?.names;
  if (!Array.isArray(names) || names.length === 0 || names.length > MAX_NAMES) return `Send 1 to ${MAX_NAMES} recipe names.`;
  if (!names.every((name) => typeof name === "string" && name.trim().length > 0 && name.length <= MAX_NAME_LENGTH)) return "Recipe names are malformed.";
  return names.map((name: string) => name.trim());
}

/** Turns Unsplash's first search result into a photo, or null when there is none or it's incomplete. */
export function toRecipePhoto(result: UnsplashResult | undefined): RecipePhoto | null {
  const url = result?.urls?.raw;
  const credit = result?.user?.name;
  const creditUrl = result?.user?.links?.html;
  if (typeof url !== "string" || !url.startsWith("https://images.unsplash.com/")) return null;
  if (typeof credit !== "string" || typeof creditUrl !== "string" || !creditUrl.startsWith("https://")) return null;
  return { url, credit, creditUrl };
}

class RateLimitError extends Error {}

async function searchPhoto(name: string, accessKey: string): Promise<RecipePhoto | null> {
  const url = new URL("https://api.unsplash.com/search/photos");
  // "food" keeps results on the plate (a search for "Honey Cinnamon Coffee Oats" alone can return a coffee mug in someone's hand).
  url.search = new URLSearchParams({ query: `${name} food`, per_page: "1", orientation: "landscape", content_filter: "high" }).toString();
  const response = await fetch(url, {
    headers: { Authorization: `Client-ID ${accessKey}`, "Accept-Version": "v1" },
    signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
  });
  if (response.status === 403 || response.status === 429) throw new RateLimitError();
  if (!response.ok) return null;
  const json = (await response.json()) as { results?: UnsplashResult[] };
  return toRecipePhoto(json.results?.[0]);
}

export async function POST(request: Request): Promise<Response> {
  const accessKey = process.env.UNSPLASH_ACCESS_KEY?.trim();
  if (!accessKey) return jsonResponse({ error: "The server is missing its UNSPLASH_ACCESS_KEY." }, 500);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Request body must be JSON." }, 400);
  }
  const names = readPhotoRequest(body);
  if (typeof names === "string") return jsonResponse({ error: names }, 400);

  try {
    const photos = await Promise.all(names.map((name) => searchPhoto(name, accessKey).catch((error) => {
      if (error instanceof RateLimitError) throw error;
      return null;
    })));
    return jsonResponse({ photos });
  } catch (error) {
    if (error instanceof RateLimitError) return jsonResponse({ error: "Homely has looked up too many photos this hour. Try again later." }, 429);
    console.error("Photos: lookup failed", error);
    return jsonResponse({ error: "Something went wrong while finding photos." }, 500);
  }
}
