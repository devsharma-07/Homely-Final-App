import { useState } from "react";
import type { Recipe } from "../data/catalog";
import { allRecipes } from "../recipeLibrary";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { RecipeThumb } from "./RecipeThumb";

interface LogMealDialogProps {
  onPick: (recipe: Recipe) => void;
  onCancel: () => void;
}

/** "Log a meal": pick something you ate without cooking it in Homely, like leftovers. */
export function LogMealDialog({ onPick, onCancel }: LogMealDialogProps) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const matches = allRecipes().filter((recipe) => !query || recipe.name.toLowerCase().includes(query) || recipe.cuisine.toLowerCase().includes(query));

  return (
    <Dialog title="Log a meal" onClose={onCancel} className="log-meal-dialog">
      <p className="dialog-hint">Ate something without cooking it here, like leftovers? Pick it to add it to today.</p>
      <label className="search-box">
        <Icon name="search" size={16} />
        <input placeholder="Search recipes…" aria-label="Search recipes" value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      {matches.length === 0 ? (
        <p className="side-empty">No recipes match "{search}".</p>
      ) : (
        <ul className="log-meal-list">
          {matches.map((recipe) => (
            <li key={recipe.id}>
              <button className="log-meal-option" onClick={() => onPick(recipe)}>
                <RecipeThumb recipe={recipe} />
                <span className="log-meal-text">
                  <span className="recipe-name">{recipe.name}</span>
                  <span className="recipe-meta">
                    {recipe.calories} kcal per serving · {recipe.cuisine}
                  </span>
                </span>
                <Icon name="chevron" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
