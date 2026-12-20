import { useState } from "react";
import { CUISINES, type Cuisine } from "../data/catalog";
import { NO_FILTERS, type RecipeFilters } from "../recipeClient";
import { hasActiveFilters } from "../search";
import { Icon } from "./Icon";

interface RecipeSearchBarProps {
  query: string;
  filters: RecipeFilters;
  onQueryChange: (query: string) => void;
  onFiltersChange: (filters: RecipeFilters) => void;
}

const TIME_OPTIONS = [15, 30, 45, 60];
const CALORIE_OPTIONS = [400, 600, 800];

/** The search box at the top of the dashboard, with cuisine, time, and calorie filters behind one Filters button. */
export function RecipeSearchBar({ query, filters, onQueryChange, onFiltersChange }: RecipeSearchBarProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeCount = [filters.cuisine, filters.maxMinutes, filters.maxCalories].filter((value) => value !== null).length;
  return (
    <div className="recipe-search" role="search">
      <div className="recipe-search-row">
        <label className="search-box recipe-search-box">
          <Icon name="search" size={19} />
          <input
            type="search"
            placeholder="Search recipes, ingredients, or cuisines…"
            aria-label="Search recipes"
            value={query}
            maxLength={80}
            onChange={(event) => onQueryChange(event.target.value)}
          />
          {query && (
            <button className="search-clear" onClick={() => onQueryChange("")} aria-label="Clear search">
              <Icon name="close" size={15} />
            </button>
          )}
        </label>
        <button
          className={`btn filters-toggle ${activeCount ? "active" : ""}`}
          aria-expanded={filtersOpen}
          aria-controls="recipe-filters"
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <Icon name="sliders" size={17} />
          Filters
          {activeCount > 0 && (
            <span className="filters-count" aria-label={`${activeCount} on`}>
              {activeCount}
            </span>
          )}
        </button>
      </div>
      {filtersOpen && (
        <div className="search-filters" id="recipe-filters">
          <select
            className={`filter-select ${filters.cuisine ? "active" : ""}`}
            aria-label="Cuisine"
            value={filters.cuisine ?? ""}
            onChange={(event) => onFiltersChange({ ...filters, cuisine: (event.target.value || null) as Cuisine | null })}
          >
            <option value="">Any cuisine</option>
            {CUISINES.map((cuisine) => (
              <option key={cuisine} value={cuisine}>
                {cuisine}
              </option>
            ))}
          </select>
          <select
            className={`filter-select ${filters.maxMinutes ? "active" : ""}`}
            aria-label="Cooking time"
            value={filters.maxMinutes ?? ""}
            onChange={(event) => onFiltersChange({ ...filters, maxMinutes: event.target.value ? Number(event.target.value) : null })}
          >
            <option value="">Any time</option>
            {TIME_OPTIONS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} min or less
              </option>
            ))}
          </select>
          <select
            className={`filter-select ${filters.maxCalories ? "active" : ""}`}
            aria-label="Calories per serving"
            value={filters.maxCalories ?? ""}
            onChange={(event) => onFiltersChange({ ...filters, maxCalories: event.target.value ? Number(event.target.value) : null })}
          >
            <option value="">Any calories</option>
            {CALORIE_OPTIONS.map((calories) => (
              <option key={calories} value={calories}>
                Under {calories} kcal
              </option>
            ))}
          </select>
          {hasActiveFilters(filters) && (
            <button className="btn btn-ghost btn-small" onClick={() => onFiltersChange(NO_FILTERS)}>
              Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}
