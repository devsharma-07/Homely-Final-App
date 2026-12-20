import type { Recipe } from "./data/catalog";
import type { ScoredRecipe } from "./recommend";
import { singular } from "./search";
import type { Settings } from "./types";

/** How well a recipe suits a folder's theme (0 to 100), and a few words on why. */
export interface ThemeFit {
  id: string;
  fit: number;
  reason: string;
}

export interface FolderTheme {
  name: string;
  description?: string;
}

/** A recipe worth adding to a folder, with why it was picked. */
export interface FolderSuggestion {
  recipe: ScoredRecipe;
  reason: string;
}

// The AI only sees this many recipes at once; the best-stocked go first.
export const MAX_CANDIDATES = 80;
// Below this, the AI thinks a recipe doesn't really suit the theme.
const MIN_AI_FIT = 40;
// Word matching is cruder, so a single matching word is enough.
const MIN_LOCAL_FIT = 25;

/** Theme first, then how much of it is in the fridge, with a nudge for the user's goals and favorite foods. */
function suggestionScore(recipe: ScoredRecipe, fit: number, settings: Settings): number {
  const goals = settings.goals.filter((goal) => recipe.goalTags.includes(goal)).length;
  const loved = settings.favoriteFoods.some((food) => recipe.ingredients.some((ingredient) => ingredient.includes(food.toLowerCase())));
  return fit * 0.6 + recipe.matchPercent * 0.4 + goals * 4 + (loved ? 5 : 0);
}

/** The recipes that best suit a folder, best first. `fits` comes from the AI, or from `localThemeFits` when it isn't available. */
export function rankSuggestions(
  candidates: readonly ScoredRecipe[],
  fits: readonly ThemeFit[],
  settings: Settings,
  source: "ai" | "local",
): FolderSuggestion[] {
  const minFit = source === "ai" ? MIN_AI_FIT : MIN_LOCAL_FIT;
  const byId = new Map(candidates.map((recipe) => [recipe.id, recipe]));
  return fits
    .filter((fit) => fit.fit >= minFit && byId.has(fit.id))
    .map((fit) => ({ recipe: byId.get(fit.id)!, reason: fit.reason, score: suggestionScore(byId.get(fit.id)!, fit.fit, settings) }))
    .sort((a, b) => b.score - a.score)
    .map(({ recipe, reason }) => ({ recipe, reason }));
}

const IGNORED_WORDS = new Set(["and", "the", "for", "with", "my", "our", "your", "recipe", "dish", "food", "meal", "idea", "thing", "some", "good", "best"]);
// Words that mean a time of day, mapped to the recipe cuisine Homely files them under.
const MEAL_WORDS: Record<string, string> = { breakfast: "breakfast", brunch: "breakfast", morning: "breakfast" };

function themeWords(theme: FolderTheme): string[] {
  const text = `${theme.name} ${theme.description ?? ""}`.toLowerCase();
  const words = text.match(/[a-z]+/g) ?? [];
  return [...new Set(words.filter((word) => word.length >= 3 && !IGNORED_WORDS.has(word)).map(singular))];
}

function recipeWords(recipe: Recipe): Set<string> {
  const text = [recipe.name, recipe.cuisine, ...recipe.tags, ...recipe.goalTags, ...recipe.ingredients].join(" ").toLowerCase();
  return new Set((text.match(/[a-z]+/g) ?? []).map(singular));
}

/**
 * Without the AI: recipes whose name, cuisine, tags, goals, or ingredients share words with the folder's name
 * and description, plus ones like those already in the folder (same cuisine or main ingredient).
 */
export function localThemeFits(theme: FolderTheme, inFolder: readonly Recipe[], candidates: readonly Recipe[]): ThemeFit[] {
  const words = themeWords(theme);
  const folderCuisines = new Set(inFolder.map((recipe) => recipe.cuisine));
  const folderMains = new Set(inFolder.flatMap((recipe) => recipe.mainIngredients ?? []));
  return candidates.map((recipe) => {
    const own = recipeWords(recipe);
    const matched = words.filter((word) => own.has(word) || own.has(MEAL_WORDS[word] ?? ""));
    const sameCuisine = folderCuisines.has(recipe.cuisine);
    const sameMain = (recipe.mainIngredients ?? []).some((main) => folderMains.has(main));
    const fit = Math.min(100, matched.length * 40 + (sameCuisine ? 25 : 0) + (sameMain ? 20 : 0));
    const reason =
      matched.length > 0 ? `Matches "${matched[0]}"` : sameMain ? "Like other recipes in this folder" : sameCuisine ? `More ${recipe.cuisine}, like this folder` : "";
    return { id: recipe.id, fit, reason };
  });
}

interface CachedPicks {
  fits: ThemeFit[];
  /** Every recipe id the AI was shown, so it's only asked again when new recipes appear. */
  offered: string[];
}

const CACHE_KEY = "homely.folderPicks.v1";
const CACHE_ENTRIES_KEPT = 40;

/** The AI's picks are kept per folder name and description, so opening a folder again costs nothing. */
export function themeCacheKey(theme: FolderTheme): string {
  return `${theme.name.trim().toLowerCase()}|${(theme.description ?? "").trim().toLowerCase()}`;
}

function readCache(storage: Storage | undefined): Record<string, CachedPicks> {
  try {
    const parsed = JSON.parse(storage?.getItem(CACHE_KEY) ?? "{}") as unknown;
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, CachedPicks>) : {};
  } catch {
    return {};
  }
}

/** Cached AI picks for this theme, if they cover every recipe being offered now. */
export function cachedFits(theme: FolderTheme, candidateIds: readonly string[], storage: Storage | undefined = globalThis.localStorage): ThemeFit[] | null {
  const cached = readCache(storage)[themeCacheKey(theme)];
  if (!cached || !Array.isArray(cached.fits) || !Array.isArray(cached.offered)) return null;
  const offered = new Set(cached.offered);
  return candidateIds.every((id) => offered.has(id)) ? cached.fits : null;
}

export function saveFits(theme: FolderTheme, fits: ThemeFit[], offered: readonly string[], storage: Storage | undefined = globalThis.localStorage): void {
  const cache = readCache(storage);
  delete cache[themeCacheKey(theme)];
  cache[themeCacheKey(theme)] = { fits, offered: [...offered] };
  const kept = Object.fromEntries(Object.entries(cache).slice(-CACHE_ENTRIES_KEPT));
  try {
    storage?.setItem(CACHE_KEY, JSON.stringify(kept));
  } catch {
    // If the browser won't save, the AI is simply asked again next time.
  }
}

/** Asks the server which candidates suit the folder. Throws an Error with a user-facing message. */
export async function fetchThemeFits(theme: FolderTheme, inFolder: readonly Recipe[], candidates: readonly Recipe[], settings: Settings): Promise<ThemeFit[]> {
  let response: Response;
  try {
    response = await fetch("/api/folder-picks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: theme.name,
        description: theme.description ?? "",
        inFolder: inFolder.slice(0, 40).map((recipe) => recipe.name.slice(0, 100)),
        candidates: candidates.slice(0, MAX_CANDIDATES).map((recipe) => ({
          id: recipe.id,
          name: recipe.name.slice(0, 100),
          cuisine: recipe.cuisine,
          tags: recipe.tags.slice(0, 20),
          ingredients: recipe.ingredients.slice(0, 30).map((ingredient) => ingredient.slice(0, 60)),
        })),
        goals: settings.goals.join(", "),
        favoriteFoods: settings.favoriteFoods.slice(0, 30),
      }),
    });
  } catch {
    throw new Error("Couldn't reach Homely's AI.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(body?.picks)) throw new Error(body?.error ?? `Picking recipes failed (error ${response.status}).`);
  return body.picks as ThemeFit[];
}
