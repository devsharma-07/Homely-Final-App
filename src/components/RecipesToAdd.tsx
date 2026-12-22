import { useEffect, useRef, useState } from "react";
import {
  cachedFits,
  fetchThemeFits,
  localThemeFits,
  MAX_CANDIDATES,
  rankSuggestions,
  saveFits,
  themeCacheKey,
  type FolderTheme,
} from "../folderPicks";
import type { ScoredRecipe } from "../recommend";
import { folderPicksLeftToday, recordFolderPick } from "../scanLimit";
import { useUsesLeft } from "../useAiUsage";
import type { Settings } from "../types";
import { Icon } from "./Icon";
import { RecipeCard } from "./RecipeCard";

interface RecipesToAddProps {
  theme: FolderTheme;
  inFolder: ScoredRecipe[];
  /** Recipes not in the folder yet, already filtered to the user's diet and allergies, best stocked first. */
  candidates: ScoredRecipe[];
  settings: Settings;
  onOpenRecipe: (id: string) => void;
  onAdd: (recipe: ScoredRecipe) => void;
}

const SHOWN_AT_FIRST = 4;
const SHOWN_AT_MOST = 8;
// When Google's AI is busy, word-matched picks show after this long; the AI's replace them if they arrive.
const AI_PATIENCE_MS = 10_000;

/** Why the AI couldn't pick, for the request it was asked about. */
interface Fallback {
  requestKey: string;
  note: string;
}

/** "Recipes to add": the recipes that best suit a folder's theme, weighed against what's in the fridge. */
export function RecipesToAdd({ theme, inFolder, candidates, settings, onOpenRecipe, onAdd }: RecipesToAddProps) {
  const [fallback, setFallback] = useState<Fallback | null>(null);
  // Bumped when the AI's picks are saved, so the cache is read again.
  const [, setSavedVersion] = useState(0);
  const [showAll, setShowAll] = useState(false);

  const offered = candidates.slice(0, MAX_CANDIDATES);
  const offeredKey = offered.map((recipe) => recipe.id).join(",");
  const requestKey = `${themeCacheKey(theme)}#${offeredKey}`;
  const fromCache = cachedFits(theme, offered.map((recipe) => recipe.id));

  // The latest folder and recipes, for the request below, which only runs again when requestKey changes.
  const latest = useRef({ theme, inFolder, offered, settings });
  useEffect(() => {
    latest.current = { theme, inFolder, offered, settings };
  });

  const picksLeft = useUsesLeft(folderPicksLeftToday);
  const needsAi = offered.length > 0 && fromCache === null;
  const outOfPicks = needsAi && picksLeft === 0;
  useEffect(() => {
    if (!needsAi || outOfPicks) return;
    let cancelled = false;
    const request = latest.current;
    const slow = setTimeout(
      () => setFallback({ requestKey, note: "Homely's AI is busy, so these are matched by words for now. Its picks will show here when they're ready." }),
      AI_PATIENCE_MS,
    );
    fetchThemeFits(request.theme, request.inFolder, request.offered, request.settings)
      .then((fits) => {
        clearTimeout(slow);
        recordFolderPick();
        saveFits(request.theme, fits, request.offered.map((recipe) => recipe.id));
        if (!cancelled) setSavedVersion((version) => version + 1);
      })
      .catch(() => {
        clearTimeout(slow);
        if (!cancelled) setFallback({ requestKey, note: "Homely's AI isn't available right now, so these are matched by words instead." });
      });
    return () => {
      cancelled = true;
      clearTimeout(slow);
    };
  }, [needsAi, outOfPicks, requestKey]);

  const failedNote = outOfPicks
    ? "Homely's AI has picked for enough folders today, so these are matched by words instead."
    : fallback?.requestKey === requestKey
      ? fallback.note
      : null;
  const failed = needsAi && failedNote !== null;
  const loading = needsAi && !failed;
  const suggestions = fromCache
    ? rankSuggestions(candidates, fromCache, settings, "ai")
    : failed
      ? rankSuggestions(candidates, localThemeFits(theme, inFolder, candidates), settings, "local")
      : [];
  const shown = suggestions.slice(0, showAll ? SHOWN_AT_MOST : SHOWN_AT_FIRST);

  return (
    <section className="panel" aria-labelledby="recipes-to-add-title" aria-busy={loading}>
      <div className="panel-head">
        <div className="panel-title">
          <Icon name="plus" />
          <h2 id="recipes-to-add-title">Recipes to add</h2>
        </div>
      </div>
      <p className="panel-subtitle">
        Picked for {theme.name} from your preferences and what's in your fridge. The bar shows how much of each you already have.
      </p>
      {loading ? (
        <div className="empty-state" role="status">
          <span className="import-spinner" aria-hidden="true" />
          Finding recipes that fit {theme.name}…
        </div>
      ) : shown.length === 0 ? (
        <div className="empty-state">
          <Icon name="info" size={28} />
          {offered.length === 0
            ? `Every recipe in Homely is already in ${theme.name}.`
            : `Nothing else in Homely fits ${theme.name} yet. Create recipes on the Dashboard to get more to choose from.`}
        </div>
      ) : (
        <>
          {failed && <p className="folder-picks-note">{failedNote}</p>}
          <div className="recipe-grid">
            {shown.map(({ recipe, reason }, index) => (
              <div key={recipe.id} className="folder-pick">
                <RecipeCard recipe={recipe} index={index} onOpen={onOpenRecipe} />
                <div className="folder-pick-foot">
                  {reason && <span className="folder-pick-reason">{reason}</span>}
                  <button className="btn btn-primary btn-small" onClick={() => onAdd(recipe)} aria-label={`Add ${recipe.name} to ${theme.name}`}>
                    <Icon name="plus" size={14} /> Add
                  </button>
                </div>
              </div>
            ))}
          </div>
          {suggestions.length > SHOWN_AT_FIRST && (
            <button className="btn btn-ghost btn-small folder-picks-more" onClick={() => setShowAll((all) => !all)}>
              {showAll ? "Show fewer" : `Show ${Math.min(suggestions.length, SHOWN_AT_MOST) - SHOWN_AT_FIRST} more`}
            </button>
          )}
        </>
      )}
    </section>
  );
}
