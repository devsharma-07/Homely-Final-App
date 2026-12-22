import { ApiError } from "@google/genai";
import { z } from "zod";
import { errorResponse, generateJson, jsonResponse, readApiKey, TaskError } from "./_gemini.js";
import { withDailyLimit } from "./_usage.js";
import { CUISINES } from "./recipes.js";

// Vercel serverless function: POST /api/import
// Body: { kind: "photo", image: <base64>, mediaType } | { kind: "website", url } | { kind: "video", url }
// Returns: ImportedRecipe, or { error }.
// Reads a recipe out of a screenshot, a recipe web page, or a YouTube video, for the user to check before saving.

type Cuisine = (typeof CUISINES)[number];

/** A recipe pulled from somewhere, in the shape of Homely's "Type it in" form. Null where it wasn't stated. */
export interface ImportedRecipe {
  name: string;
  cuisine: Cuisine;
  servings: number | null;
  minutes: number | null;
  calories: number | null;
  /** One per line, amount first, like "2 cups rice". */
  ingredients: string[];
  steps: string[];
}

export type ImportRequest =
  | { kind: "photo"; image: string; mediaType: "image/jpeg" | "image/png" | "image/webp" }
  | { kind: "website"; url: string }
  | { kind: "video"; url: string };

const MAX_IMAGE_BASE64_LENGTH = 4_000_000;
const MAX_URL_LENGTH = 2_000;
const MAX_PAGE_BYTES = 3_000_000;
// Enough for any recipe page's text; the rest is usually comments and footers.
const MAX_PAGE_TEXT = 40_000;
const PAGE_FETCH_TIMEOUT_MS = 10_000;
const READ_TIMEOUT_MS = 30_000;
// Watching a video takes Gemini much longer than reading a page.
const VIDEO_TIMEOUT_MS = 90_000;
const MAX_LINES = 40;

const ExtractedSchema = z.object({
  found: z.boolean(),
  name: z.string(),
  cuisine: z.enum(CUISINES),
  servings: z.number(),
  minutes: z.number(),
  caloriesPerServing: z.number(),
  ingredients: z.array(z.string()),
  steps: z.array(z.string()),
});

const PROMPT = [
  "Extract the recipe for a cooking app.",
  "If there is no recipe here, set found to false and leave the rest empty.",
  "name: the dish's name.",
  "cuisine: the closest of the allowed cuisines (Breakfast for breakfast dishes).",
  "servings: how many people it serves. minutes: total time including prep.",
  "caloriesPerServing: as stated, otherwise your best estimate from the ingredients.",
  "ingredients: one per item, amount first, like '2 cups rice' or '1 onion, diced'. Keep the recipe's own amounts.",
  "steps: one instruction per item in order, without numbers. Keep times and temperatures.",
  "Use the language of the recipe, but convert nothing.",
].join("\n");

// ---------- Checking the request ----------

/** A link Homely may fetch: http(s) to a public website, never this server or a private network. */
export function isPublicWebUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  const host = url.hostname.toLowerCase();
  if (!host.includes(".") || host === "localhost" || /\.(localhost|local|internal|home|lan)$/.test(host)) return false;
  // IP addresses (v4 like 10.0.0.1, or v6 in brackets) are refused outright, which rules out private networks.
  if (/^\d+(\.\d+){3}$/.test(host) || host.startsWith("[")) return false;
  return true;
}

/** The YouTube video ID in a watch, short, Shorts, or embed link; null for anything else. */
export function youtubeVideoId(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com") {
    id = url.searchParams.get("v") ?? url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1] ?? null;
  }
  return id && /^[\w-]{6,20}$/.test(id) ? id : null;
}

/** Checks the request body; returns the request, or an error message. */
export function readImportRequest(body: unknown): ImportRequest | string {
  const raw = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  if (raw.kind === "photo") {
    const mediaType = raw.mediaType;
    if (mediaType !== "image/jpeg" && mediaType !== "image/png" && mediaType !== "image/webp") return "Send a JPEG, PNG, or WebP photo.";
    if (typeof raw.image !== "string" || raw.image.length === 0 || raw.image.length > MAX_IMAGE_BASE64_LENGTH) return "That photo is missing or too large.";
    return { kind: "photo", image: raw.image, mediaType };
  }
  if (raw.kind === "website" || raw.kind === "video") {
    const url = typeof raw.url === "string" ? raw.url.trim() : "";
    if (!url || url.length > MAX_URL_LENGTH) return "Paste a link to the recipe.";
    if (raw.kind === "video") {
      if (!youtubeVideoId(url)) return "Homely can read YouTube videos only. For TikTok or Instagram, take a screenshot of the recipe and import that instead.";
      return { kind: "video", url };
    }
    if (!isPublicWebUrl(url)) return "That doesn't look like a link to a website. It should start with https://";
    return { kind: "website", url };
  }
  return "Unknown kind of import.";
}

// ---------- Recipe pages ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", deg: "°", frac12: "½", frac14: "¼", frac34: "¾" };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z\d]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const value = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(value) && value > 0 && value < 0x110000 ? String.fromCodePoint(value) : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** Plain text from a bit of HTML: tags removed, entities decoded, spaces tidied. */
function cleanText(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

/** The readable text of a page, for Gemini when the page has no recipe data. */
export function htmlToText(html: string): string {
  const withoutCode = html.replace(/<(script|style|noscript|svg|iframe|nav|footer|header)\b[\s\S]*?<\/\1>/gi, " ");
  const withBreaks = withoutCode.replace(/<\/?(p|div|li|h[1-6]|br|tr|section|article)\b[^>]*>/gi, "\n");
  return decodeEntities(withBreaks.replace(/<[^>]*>/g, " "))
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_PAGE_TEXT);
}

/** Minutes in an ISO 8601 duration like "PT1H30M"; null when it can't be read. */
export function isoDurationMinutes(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = value.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i);
  if (!match) return null;
  const [, days, hours, minutes] = match.map((part) => Number(part ?? 0));
  const total = days * 1440 + hours * 60 + minutes;
  return total > 0 ? total : null;
}

function firstNumber(value: unknown): number | null {
  const text = Array.isArray(value) ? value.map(String).join(" ") : typeof value === "number" ? String(value) : typeof value === "string" ? value : "";
  const match = text.match(/\d+(\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function texts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(texts);
  return [];
}

/** Steps from schema.org recipeInstructions: a string, a list of strings, HowToSteps, or HowToSections of steps. */
function instructionSteps(value: unknown): string[] {
  if (typeof value === "string") return value.split(/\n+|(?<=\.)\s+(?=\d+\.\s)/).map(cleanText);
  if (Array.isArray(value)) return value.flatMap(instructionSteps);
  if (typeof value === "object" && value !== null) {
    const step = value as Record<string, unknown>;
    if (step.itemListElement) return instructionSteps(step.itemListElement);
    return texts(step.text ?? step.name).map(cleanText);
  }
  return [];
}

const CUISINE_WORDS: [Cuisine, RegExp][] = [
  ["Breakfast", /breakfast|brunch/i],
  ["Italian", /italian/i],
  ["Mexican", /mexican|tex-mex|latin/i],
  ["Indian", /indian|pakistani|bangladeshi/i],
  ["Asian", /asian|chinese|japanese|thai|korean|vietnamese|filipino|malaysian|indonesian/i],
  ["Mediterranean", /mediterranean|greek|turkish|lebanese|middle eastern|moroccan|spanish/i],
];

/** Homely's closest cuisine for the words a page uses (cuisine and category), American when nothing matches. */
export function closestCuisine(words: string[]): Cuisine {
  const joined = words.join(" ");
  return CUISINE_WORDS.find(([, pattern]) => pattern.test(joined))?.[0] ?? "American";
}

function isRecipeNode(node: Record<string, unknown>): boolean {
  const type = node["@type"];
  return type === "Recipe" || (Array.isArray(type) && type.includes("Recipe"));
}

/** Finds a schema.org Recipe in the page's JSON-LD (most recipe sites include one), however it is nested. */
export function findJsonLdRecipe(html: string): Record<string, unknown> | null {
  for (const match of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try {
      data = JSON.parse(match[1].trim());
    } catch {
      continue;
    }
    const queue: unknown[] = [data];
    while (queue.length > 0) {
      const node = queue.shift();
      if (Array.isArray(node)) queue.push(...node);
      else if (typeof node === "object" && node !== null) {
        const record = node as Record<string, unknown>;
        if (isRecipeNode(record)) return record;
        if (record["@graph"]) queue.push(record["@graph"]);
      }
    }
  }
  return null;
}

/** Homely's recipe from a schema.org Recipe; null when it lacks a name, ingredients, or steps. */
export function recipeFromJsonLd(node: Record<string, unknown>): ImportedRecipe | null {
  const name = cleanText(texts(node.name)[0] ?? "");
  const ingredients = texts(node.recipeIngredient ?? node.ingredients).map(cleanText);
  const steps = instructionSteps(node.recipeInstructions);
  if (!name || ingredients.length === 0 || steps.length === 0) return null;
  const nutrition = (node.nutrition ?? {}) as Record<string, unknown>;
  return normalizeImported({
    name,
    cuisine: closestCuisine([...texts(node.recipeCuisine), ...texts(node.recipeCategory), ...texts(node.keywords)]),
    servings: firstNumber(node.recipeYield),
    minutes: isoDurationMinutes(node.totalTime) ?? sumMinutes(node.prepTime, node.cookTime),
    calories: firstNumber(nutrition.calories),
    ingredients,
    steps,
  });
}

function sumMinutes(...durations: unknown[]): number | null {
  const total = durations.reduce<number>((sum, duration) => sum + (isoDurationMinutes(duration) ?? 0), 0);
  return total > 0 ? total : null;
}

/** Trims, caps, and range-checks an imported recipe so the form gets sensible values. */
export function normalizeImported(recipe: ImportedRecipe): ImportedRecipe {
  const inRange = (value: number | null, min: number, max: number) => (value !== null && Number.isFinite(value) && value >= min && value <= max ? Math.round(value) : null);
  const lines = (list: string[]) =>
    list
      .map((line) => line.replace(/^\s*(step\s*)?\d+[.):]\s*/i, "").trim())
      .filter(Boolean)
      .map((line) => line.slice(0, 300))
      .slice(0, MAX_LINES);
  return {
    name: recipe.name.trim().slice(0, 60),
    cuisine: recipe.cuisine,
    servings: inRange(recipe.servings, 1, 24),
    minutes: inRange(recipe.minutes, 1, 1440),
    calories: inRange(recipe.calories, 20, 3000),
    ingredients: lines(recipe.ingredients),
    steps: lines(recipe.steps),
  };
}

/** Downloads a recipe page, refusing anything that ends up on a private address or is too big. */
async function fetchPage(url: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; HomelyRecipeImport/1.0)", Accept: "text/html,application/xhtml+xml" },
      redirect: "follow",
      signal: AbortSignal.timeout(PAGE_FETCH_TIMEOUT_MS),
    });
  } catch {
    throw new TaskError("Couldn't open that website. Check the link and try again.", 422);
  }
  if (!isPublicWebUrl(response.url || url)) throw new TaskError("That link leads somewhere Homely can't open.", 422);
  if (response.status === 401 || response.status === 403) {
    throw new TaskError("That website blocks apps from reading it. Take a screenshot of the recipe and import that instead.", 422);
  }
  if (!response.ok) throw new TaskError(`That website answered with an error (${response.status}). Check the link.`, 422);
  if (!(response.headers.get("content-type") ?? "text/html").includes("html")) throw new TaskError("That link isn't a web page.", 422);
  const html = await response.text();
  return html.length > MAX_PAGE_BYTES ? html.slice(0, MAX_PAGE_BYTES) : html;
}

// ---------- Asking Gemini ----------

async function extractWithGemini(apiKey: string, contents: Parameters<typeof generateJson>[0]["contents"], timeoutMs: number, where: string): Promise<ImportedRecipe> {
  const raw = await generateJson({
    apiKey,
    contents,
    schema: ExtractedSchema,
    timeoutMs,
    unreadableMessage: `Homely couldn't make sense of the recipe in that ${where}.`,
    label: "Import",
  });
  const recipe = normalizeImported({
    name: raw.name,
    cuisine: raw.cuisine,
    servings: raw.servings,
    minutes: raw.minutes,
    calories: raw.caloriesPerServing,
    ingredients: raw.ingredients,
    steps: raw.steps,
  });
  if (!raw.found || !recipe.name || recipe.ingredients.length === 0 || recipe.steps.length === 0) {
    throw new TaskError(`Homely couldn't find a recipe in that ${where}.`, 422);
  }
  return recipe;
}

/** Reads the recipe from wherever it is. Throws a TaskError with a message for the user if it can't. */
async function readRecipe(importRequest: ImportRequest): Promise<ImportedRecipe> {
  // Recipe sites usually describe the recipe exactly in their page data, which needs no AI at all.
  let pageText = "";
  if (importRequest.kind === "website") {
    const html = await fetchPage(importRequest.url);
    const node = findJsonLdRecipe(html);
    const fromPage = node && recipeFromJsonLd(node);
    if (fromPage) return fromPage;
    pageText = htmlToText(html);
    if (pageText.length < 200) throw new TaskError("That page has almost no text. Take a screenshot of the recipe and import that instead.", 422);
  }

  const apiKey = readApiKey();
  if (!apiKey) throw new TaskError("The server is missing its GEMINI_API_KEY.", 500);
  if (importRequest.kind === "photo") {
    const contents = [{ inlineData: { mimeType: importRequest.mediaType, data: importRequest.image } }, { text: PROMPT }];
    return await extractWithGemini(apiKey, contents, READ_TIMEOUT_MS, "photo");
  }
  if (importRequest.kind === "video") {
    const videoUrl = `https://www.youtube.com/watch?v=${youtubeVideoId(importRequest.url)}`;
    const contents = [{ fileData: { fileUri: videoUrl, mimeType: "video/mp4" } }, { text: `${PROMPT}\nUse what is said and shown in the video, and its description.` }];
    return await extractWithGemini(apiKey, contents, VIDEO_TIMEOUT_MS, "video");
  }
  return await extractWithGemini(apiKey, `${PROMPT}\n\nThe recipe page's text:\n${pageText}`, READ_TIMEOUT_MS, "page");
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Request body must be JSON." }, 400);
  }
  const importRequest = readImportRequest(body);
  if (typeof importRequest === "string") return jsonResponse({ error: importRequest }, 400);

  try {
    return jsonResponse(await withDailyLimit(request, "import", () => readRecipe(importRequest)));
  } catch (error) {
    // Gemini refuses videos it can't watch (private, removed, or age-restricted) with a permission error.
    if (importRequest.kind === "video" && error instanceof ApiError && (error.status === 403 || error.status === 400)) {
      return jsonResponse({ error: "Homely couldn't open that video. Check that it's public and the link is right." }, 422);
    }
    return errorResponse(error, "Import", "Something went wrong while reading that recipe.");
  }
}
