import { z } from "zod";
import { errorResponse, generateJson, jsonResponse, readApiKey } from "./_gemini.js";
import { withDailyLimit } from "./_usage.js";

// Vercel serverless function: POST /api/folder-picks
// Body: FolderPicksRequest (below). Returns: { picks: FolderPick[] } or { error }
// Gemini judges which of Homely's recipes suit a folder's theme, like "Christmas".
// The app then weighs that against what's in the fridge, so stock never reaches the AI.

const PER_MODEL_TIMEOUT_MS = 12_000;
const MAX_CANDIDATES = 80;
const MAX_PICKS = 12;

const PicksSchema = z.object({
  picks: z.array(z.object({ id: z.string(), fit: z.number(), reason: z.string() })),
});

export interface FolderCandidate {
  id: string;
  name: string;
  cuisine: string;
  tags: string[];
  ingredients: string[];
}

export interface FolderPicksRequest {
  name: string;
  description: string;
  /** Names of recipes already in the folder, as examples of what belongs. */
  inFolder: string[];
  candidates: FolderCandidate[];
  goals: string;
  favoriteFoods: string[];
}

/** How well a recipe suits the folder (0 to 100) and a few words on why. */
export interface FolderPick {
  id: string;
  fit: number;
  reason: string;
}

function isShortString(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length <= maxLength;
}

function shortStrings(value: unknown, maxItems: number, maxLength: number): string[] | null {
  if (!Array.isArray(value) || value.length > maxItems) return null;
  return value.every((entry) => isShortString(entry, maxLength)) ? (value as string[]) : null;
}

function readCandidate(value: unknown): FolderCandidate | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  const tags = shortStrings(raw.tags, 20, 40);
  const ingredients = shortStrings(raw.ingredients, 30, 60);
  if (!isShortString(raw.id, 60) || !raw.id || !isShortString(raw.name, 100) || !isShortString(raw.cuisine, 40) || !tags || !ingredients) return null;
  return { id: raw.id, name: raw.name, cuisine: raw.cuisine, tags, ingredients };
}

/** Checks the request body; returns the request, or an error message. */
export function readFolderPicksRequest(body: unknown): FolderPicksRequest | string {
  if (typeof body !== "object" || body === null) return "Request body must be JSON.";
  const raw = body as Record<string, unknown>;
  const name = isShortString(raw.name, 40) ? raw.name.trim() : "";
  if (!name) return "The folder needs a name.";
  const description = isShortString(raw.description, 120) ? raw.description.trim() : "";
  const inFolder = shortStrings(raw.inFolder, 40, 100);
  if (!inFolder) return "The folder's recipes are malformed.";
  if (!Array.isArray(raw.candidates) || raw.candidates.length === 0 || raw.candidates.length > MAX_CANDIDATES) {
    return `Send 1 to ${MAX_CANDIDATES} recipes to choose from.`;
  }
  const candidates = raw.candidates.map(readCandidate);
  if (candidates.some((candidate) => candidate === null)) return "A recipe to choose from is malformed.";
  const goals = isShortString(raw.goals, 200) ? raw.goals : "";
  const favoriteFoods = shortStrings(raw.favoriteFoods, 30, 40) ?? [];
  return { name, description, inFolder, candidates: candidates as FolderCandidate[], goals, favoriteFoods };
}

function buildPrompt(request: FolderPicksRequest): string {
  return [
    `A person keeps a recipe folder called "${request.name}" in a cooking app.`,
    request.description ? `They describe it as: "${request.description}".` : "It has no description, so judge by its name.",
    request.inFolder.length > 0 ? `Recipes already in it: ${request.inFolder.join("; ")}.` : "It has no recipes yet.",
    request.goals ? `Their goals: ${request.goals}.` : "",
    request.favoriteFoods.length > 0 ? `Foods they love: ${request.favoriteFoods.join(", ")}.` : "",
    "",
    "Recipes they could add (id | name | cuisine | tags | ingredients):",
    ...request.candidates.map((recipe) => `${recipe.id} | ${recipe.name} | ${recipe.cuisine} | ${recipe.tags.join(", ")} | ${recipe.ingredients.join(", ")}`),
    "",
    `Pick up to ${MAX_PICKS} recipes from the list that truly suit the folder's theme, best fit first.`,
    "fit: 0 to 100, how well it suits the theme (a holiday, an occasion, a meal of the day, a mood, a diet, a cuisine).",
    "Leave out recipes that don't suit the theme at all, even if that means picking few or none.",
    "Only use ids from the list. reason: at most 8 words on why it fits, written to the person, no ending period.",
  ]
    .filter((line, index, lines) => line !== "" || lines[index - 1] !== "")
    .join("\n");
}

/** Keeps only picks for recipes that were offered, once each, with sensible numbers and reasons. */
export function cleanPicks(raw: z.infer<typeof PicksSchema>, candidateIds: ReadonlySet<string>): FolderPick[] {
  const seen = new Set<string>();
  return raw.picks
    .filter((pick) => {
      if (!candidateIds.has(pick.id) || seen.has(pick.id)) return false;
      seen.add(pick.id);
      return true;
    })
    .map((pick) => {
      const reason = pick.reason.trim().replace(/\.$/, "").slice(0, 80);
      return { id: pick.id, fit: Math.round(Math.min(Math.max(pick.fit, 0), 100)), reason: reason.charAt(0).toUpperCase() + reason.slice(1) };
    })
    .slice(0, MAX_PICKS);
}

export async function POST(request: Request): Promise<Response> {
  const apiKey = readApiKey();
  if (!apiKey) return jsonResponse({ error: "The server is missing its GEMINI_API_KEY." }, 500);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Request body must be JSON." }, 400);
  }
  const picksRequest = readFolderPicksRequest(body);
  if (typeof picksRequest === "string") return jsonResponse({ error: picksRequest }, 400);

  try {
    const answer = await withDailyLimit(request, "folder-picks", async () => {
      const raw = await generateJson({
        apiKey,
        contents: buildPrompt(picksRequest),
        schema: PicksSchema,
        timeoutMs: PER_MODEL_TIMEOUT_MS,
        unreadableMessage: "Homely's AI sent back picks it couldn't read.",
        label: "Folder picks",
      });
      return { picks: cleanPicks(raw, new Set(picksRequest.candidates.map((candidate) => candidate.id))) };
    });
    return jsonResponse(answer);
  } catch (error) {
    return errorResponse(error, "Folder picks", "Something went wrong while picking recipes for this folder.");
  }
}
