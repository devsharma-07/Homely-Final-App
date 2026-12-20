import { useState } from "react";
import type { ScoredRecipe } from "../recommend";
import { matchesSearch } from "../search";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { RecipeThumb } from "./RecipeThumb";

/** A list of recipes to browse in the popup, like "Favorites" or one of the user's folders. */
export interface RecipeSource {
  id: string;
  name: string;
  recipes: ScoredRecipe[];
}

interface AddRecipesDialogProps {
  folderName: string;
  /** Recipes already in the folder: shown ticked, and can't be picked again. */
  alreadyIn: ReadonlySet<string>;
  /** "All recipes" first, then the other folders. */
  sources: RecipeSource[];
  onAdd: (recipes: ScoredRecipe[]) => void;
  onClose: () => void;
}

/** "Add recipes": search or browse other folders, tick several recipes, then add them all at once. */
export function AddRecipesDialog({ folderName, alreadyIn, sources, onAdd, onClose }: AddRecipesDialogProps) {
  const [query, setQuery] = useState("");
  const [sourceId, setSourceId] = useState(sources[0].id);
  // Kept in the order they were ticked, and across searches and folders.
  const [picked, setPicked] = useState<ScoredRecipe[]>([]);
  const pickedIds = new Set(picked.map((recipe) => recipe.id));

  const source = sources.find((candidate) => candidate.id === sourceId) ?? sources[0];
  const shown = source.recipes.filter((recipe) => matchesSearch(recipe, query));
  const toggle = (recipe: ScoredRecipe) =>
    setPicked((current) => (current.some((other) => other.id === recipe.id) ? current.filter((other) => other.id !== recipe.id) : [...current, recipe]));
  const addLabel = picked.length === 0 ? "Add recipes" : `Add ${picked.length} recipe${picked.length === 1 ? "" : "s"}`;

  return (
    <Dialog
      title={`Add recipes to ${folderName}`}
      onClose={onClose}
      className="add-recipes"
      footer={
        <div className="add-recipes-footer">
          <button className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary btn-large" disabled={picked.length === 0} onClick={() => onAdd(picked)}>
            <Icon name="plus" size={16} /> {addLabel}
          </button>
        </div>
      }
    >
      <label className="search-box add-recipes-search">
        <Icon name="search" size={17} />
        <span className="visually-hidden">Search recipes to add</span>
        <input type="search" value={query} placeholder="Search recipes or ingredients" onChange={(event) => setQuery(event.target.value)} />
      </label>

      <div className="filter-chips add-recipes-sources" role="group" aria-label="Browse">
        {sources.map((candidate) => (
          <button
            key={candidate.id}
            className={`filter-chip ${candidate.id === source.id ? "active" : ""}`}
            aria-pressed={candidate.id === source.id}
            onClick={() => setSourceId(candidate.id)}
          >
            {candidate.name} <span className="chip-count">{candidate.recipes.length}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="empty-state">
          <Icon name="info" size={26} />
          {query.trim() ? `No recipes in ${source.name} match "${query.trim()}".` : `${source.name} has no recipes yet.`}
        </div>
      ) : (
        <ul className="add-recipes-list" aria-label={`Recipes in ${source.name}`}>
          {shown.map((recipe) => {
            const inFolder = alreadyIn.has(recipe.id);
            return (
              <li key={recipe.id}>
                <label className={`add-recipes-row ${inFolder ? "is-in-folder" : ""}`}>
                  <input type="checkbox" checked={inFolder || pickedIds.has(recipe.id)} disabled={inFolder} onChange={() => toggle(recipe)} />
                  <RecipeThumb recipe={recipe} />
                  <span className="add-recipes-text">
                    <span className="add-recipes-name">{recipe.name}</span>
                    <span className="add-recipes-meta">
                      {inFolder ? `Already in ${folderName}` : recipe.web ? recipe.web.origin : `${recipe.calories} kcal · ${recipe.time} min`}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
