import { useState, type ReactNode } from "react";
import { daysUntil } from "../expiry";
import { expiringItems, type ScoredRecipe } from "../recommend";
import { NO_FILTERS } from "../recipeClient";
import { dishesLabel, groupResults, searchRecipes } from "../search";
import type { FridgeItem } from "../types";
import type { FilterId } from "./FridgeScreen";
import { Icon } from "./Icon";
import { RecipeCard } from "./RecipeCard";
import { hasSome } from "../stock";

interface DashboardProps {
  items: FridgeItem[];
  /** Every recipe, scored; used for the "ready to cook" count. */
  recipes: ScoredRecipe[];
  /** What "Recommended for you" lists: the same, minus anything shown in the AI section. */
  recommended: ScoredRecipe[];
  onOpenRecipe: (id: string) => void;
  onScan: () => void;
  /** Opens My Fridge showing just these items. */
  onShowFridge: (filter: FilterId) => void;
  /** The short "This week's meals" panel. */
  mealPlan?: ReactNode;
  /** The "time for a grocery run" alert, when there is one. */
  shopAlert?: ReactNode;
  /** The "Try something new" panel. */
  explore?: ReactNode;
  /** The search bar shown at the top. */
  search: ReactNode;
  /** Search results while the user is searching or filtering; null shows the normal dashboard. */
  searchResults: ScoredRecipe[] | null;
  searchQuery: string;
  /** Online recipes for the search; null when not searching by name. */
  web: WebResults | null;
  /** "Create tailored recipes", shown under search results and under "Recommended for you". */
  aiPanel: ReactNode;
  /** The fridge, grocery, and nutrition row at the top. */
  summary: ReactNode;
  /** Searches recipes that use an ingredient (from Use it up). */
  onFindRecipes: (ingredient: string) => void;
}

type ResultsView = "all" | "dishes" | "alsoUses";

export function RecipeGrid({ recipes, onOpenRecipe }: { recipes: ScoredRecipe[]; onOpenRecipe: (id: string) => void }) {
  return (
    <div className="recipe-grid">
      {recipes.map((recipe, index) => (
        <RecipeCard key={recipe.id} recipe={recipe} index={index} onOpen={onOpenRecipe} />
      ))}
    </div>
  );
}

/** How many search results show before "Load more". */
const RESULTS_PAGE = 10;

export interface WebResults {
  /** Online recipes matching the search, scored against the fridge. */
  recipes: ScoredRecipe[];
  status: "loading" | "done" | "error";
  /** True when the online library has more matches to look up. */
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}

interface SearchResultsProps {
  results: ScoredRecipe[];
  web: WebResults | null;
  query: string;
  onOpenRecipe: (id: string) => void;
}

/**
 * Shown while searching: Homely's matching recipes (best fridge match first), then recipes from the web, 10 at a time.
 * An ingredient search splits into dishes built around it and dishes that also use it, with chips to pick one.
 */
function SearchResults({ results, web, query, onOpenRecipe }: SearchResultsProps) {
  const [view, setView] = useState<ResultsView>("all");
  const [limit, setLimit] = useState(RESULTS_PAGE);
  const trimmed = query.trim();
  const all = [...results, ...(web?.recipes ?? [])];
  const { dishes, alsoUses } = groupResults(all, trimmed);
  const split = dishes.length > 0 && alsoUses.length > 0;
  const dishesTitle = split ? dishesLabel(trimmed) : "";
  const alsoUsesTitle = `Also uses ${trimmed.toLowerCase()}`;
  const views: { id: ResultsView; label: string; count: number }[] = [
    { id: "all", label: "All", count: all.length },
    { id: "dishes", label: dishesTitle, count: dishes.length },
    { id: "alsoUses", label: alsoUsesTitle, count: alsoUses.length },
  ];
  const list = !split || view === "all" ? [...dishes, ...alsoUses] : view === "dishes" ? dishes : alsoUses;
  const shown = list.slice(0, limit);
  const shownDishes = shown.filter((recipe) => dishes.includes(recipe));
  const shownAlsoUses = shown.filter((recipe) => alsoUses.includes(recipe));
  const searchingOnline = web?.status === "loading";
  const canLoadMore = list.length > limit || (web?.hasMore ?? false);
  // The online library is a few hundred dishes, so say when it's run out instead of quietly hiding the button.
  const reachedEnd = web?.status === "done" && !canLoadMore && list.length > RESULTS_PAGE;

  function loadMore() {
    // Fetch the next online page whenever what's already loaded is about to run out.
    if (list.length < limit + RESULTS_PAGE && web?.hasMore) web.onLoadMore();
    setLimit(limit + RESULTS_PAGE);
  }

  return (
    <section className="panel" aria-labelledby="search-results-title" aria-busy={searchingOnline}>
      <div className="panel-head">
        <div className="panel-title">
          <Icon name="search" />
          <h2 id="search-results-title">{trimmed ? `Results for "${trimmed}"` : "Filtered recipes"}</h2>
        </div>
        <span className="pill">
          {all.length}
          {web?.hasMore ? "+" : ""} recipe{all.length === 1 ? "" : "s"}
        </span>
      </div>
      {web && <p className="panel-subtitle">Homely's recipes, plus real recipes from around the web.</p>}
      {all.length === 0 ? (
        <div className="empty-state">
          <Icon name="search" size={28} />
          <p>{searchingOnline ? "Searching recipes online…" : "No recipes match. Homely's AI can create some for you below."}</p>
        </div>
      ) : !split ? (
        <RecipeGrid recipes={shown} onOpenRecipe={onOpenRecipe} />
      ) : (
        <>
          <div className="filter-chips result-chips" role="group" aria-label="Show results">
            {views.map((option) => (
              <button
                key={option.id}
                className={`filter-chip ${view === option.id ? "active" : ""}`}
                aria-pressed={view === option.id}
                onClick={() => {
                  setView(option.id);
                  setLimit(RESULTS_PAGE);
                }}
              >
                {option.label} <span className="chip-count">{option.count}</span>
              </button>
            ))}
          </div>
          {shownDishes.length > 0 && (
            <div className="result-group">
              <h3 className="result-group-title">{dishesTitle}</h3>
              <p className="panel-subtitle">Recipes built around {trimmed.toLowerCase()}.</p>
              <RecipeGrid recipes={shownDishes} onOpenRecipe={onOpenRecipe} />
            </div>
          )}
          {shownAlsoUses.length > 0 && (
            <div className="result-group">
              <h3 className="result-group-title">{alsoUsesTitle}</h3>
              <p className="panel-subtitle">
                {trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase()} {trimmed.toLowerCase().endsWith("s") ? "are" : "is"} one of the
                ingredients.
              </p>
              <RecipeGrid recipes={shownAlsoUses} onOpenRecipe={onOpenRecipe} />
            </div>
          )}
        </>
      )}
      {all.length > 0 && searchingOnline && <p className="results-note">Searching recipes online…</p>}
      {web?.status === "error" && <p className="results-note">Couldn't reach the online recipe library, so only Homely's recipes are shown. Check your connection.</p>}
      {reachedEnd && (
        <p className="results-note">
          That's every {trimmed.toLowerCase()} recipe Homely and the online library have for you. For more ideas, create new ones with AI below.
        </p>
      )}
      {canLoadMore && (
        <button className="btn load-more" onClick={loadMore} disabled={web?.loadingMore}>
          {web?.loadingMore ? "Loading…" : "Load more recipes"}
        </button>
      )}
    </section>
  );
}

const RECIPES_SHOWN = 8;

/** "Today", "Tomorrow", "3 days", or for food past its date "Expired yesterday" / "Expired 4 days ago". */
function timeLeft(item: FridgeItem): string {
  const days = daysUntil(item.expiry);
  if (days < 0) return days === -1 ? "Expired yesterday" : `Expired ${-days} days ago`;
  return days === 0 ? "Today" : days === 1 ? "Tomorrow" : `${days} days`;
}

/** How many items each Use it up group shows before "View all". */
const USE_CHIPS_SHOWN = 3;

const bySoonest = (a: FridgeItem, b: FridgeItem) => a.expiry.localeCompare(b.expiry) || a.name.localeCompare(b.name);

interface UseChipsProps {
  items: FridgeItem[];
  /** Labels the list for screen readers, e.g. "Expiring soon". */
  label: string;
  onFindRecipes: (ingredient: string) => void;
}

function UseChips({ items, label, onFindRecipes }: UseChipsProps) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? items : items.slice(0, USE_CHIPS_SHOWN);
  return (
    <ul className="use-chips" aria-label={label}>
      {shown.map((item) => {
        const left = timeLeft(item);
        const tone = left.startsWith("Expired") ? "use-expired-tag" : left === "Today" || left === "Tomorrow" ? "use-urgent" : "";
        return (
          <li key={item.id}>
            <button className="use-chip" onClick={() => onFindRecipes(item.name)} aria-label={`Find recipes that use ${item.name} (${left.toLowerCase()})`}>
              {item.name}
              <span className={`use-when ${tone}`}>{left}</span>
            </button>
          </li>
        );
      })}
      {items.length > USE_CHIPS_SHOWN && (
        <li>
          <button className="use-more" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}>
            {showAll ? "Show less" : `View all ${items.length}`}
          </button>
        </li>
      )}
    </ul>
  );
}

interface UseItUpProps {
  items: FridgeItem[];
  onFindRecipes: (ingredient: string) => void;
  onShowFridge: (filter: FilterId) => void;
}

/**
 * Food to use soon and food already past its date, soonest first. Tapping one searches recipes that use it,
 * best fridge match first. Used-up items (quantity 0) are left out: there's nothing left to use.
 */
function UseItUp({ items, onFindRecipes, onShowFridge }: UseItUpProps) {
  const { expired, soon } = expiringItems(items);
  const toUse = soon.filter(hasSome).sort(bySoonest);
  const past = expired.filter(hasSome).sort((a, b) => bySoonest(b, a));
  if (toUse.length === 0 && past.length === 0) return null;

  return (
    <section className="panel use-it-up" aria-labelledby="use-it-up-title">
      <div className="section-head">
        <div>
          <h2 id="use-it-up-title">Use it up</h2>
          <p>Click expiring ingredients to find recipes that you can make with it.</p>
        </div>
        <button className="link-button" onClick={() => onShowFridge(toUse.length > 0 ? "soon" : "expired")}>
          View in My Fridge <Icon name="chevron" size={13} />
        </button>
      </div>
      {toUse.length > 0 && (
        <div className="use-group">
          <h3 className="use-group-title">Expiring in the next 3 days</h3>
          <UseChips items={toUse} label="Expiring in the next 3 days" onFindRecipes={onFindRecipes} />
        </div>
      )}
      {past.length > 0 && (
        <div className="use-group">
          <h3 className="use-group-title">
            <Icon name="warning" size={15} /> Expired
          </h3>
          <p className="use-group-hint">Check these before cooking: many foods are still fine for a few days, others should go.</p>
          <UseChips items={past} label="Expired" onFindRecipes={onFindRecipes} />
        </div>
      )}
    </section>
  );
}

export function Dashboard({
  items,
  recipes,
  recommended,
  onOpenRecipe,
  onScan,
  onShowFridge,
  shopAlert,
  mealPlan,
  explore,
  search,
  searchResults,
  searchQuery,
  web,
  aiPanel,
  summary,
  onFindRecipes,
}: DashboardProps) {
  const readyCount = recipes.filter((recipe) => recipe.missing.length === 0).length;

  if (searchResults) {
    return (
      <div className="stack">
        {/* An empty slot where the summary goes, so the search box keeps its place (and focus) as results appear. */}
        {null}
        {search}
        <SearchResults key={searchQuery.trim().toLowerCase()} results={searchResults} web={web} query={searchQuery} onOpenRecipe={onOpenRecipe} />
        {aiPanel}
      </div>
    );
  }

  return (
    <div className="stack">
      {summary}
      {search}
      {shopAlert}
      {mealPlan}
      {items.length === 0 ? (
        <div className="welcome-scan">
          <div>
            <h2>Start by scanning your groceries</h2>
            <p>Snap a receipt or your grocery haul and Homely fills your fridge, tracks expiry dates, and matches recipes.</p>
          </div>
          <button className="btn btn-primary btn-large" onClick={onScan}>
            <Icon name="camera" /> Scan groceries
          </button>
        </div>
      ) : (
        <UseItUp items={items} onFindRecipes={onFindRecipes} onShowFridge={onShowFridge} />
      )}

      <RecommendedPanel recommended={recommended} readyCount={readyCount} onOpenRecipe={onOpenRecipe} />

      {aiPanel}
      {explore}
    </div>
  );
}

/** A search box inside "Recommended for you" (My Recipes has one), with online recipes for the search. */
export interface RecommendedSearch {
  query: string;
  onQueryChange: (query: string) => void;
  /** Online recipes for the search; null when the box is empty. */
  web: WebResults | null;
}

/** "Recommended for you": recipes matched to the fridge, diet, and goals. Shown on the Dashboard and My Recipes. */
export function RecommendedPanel({
  recommended,
  readyCount,
  search,
  onOpenRecipe,
}: {
  recommended: ScoredRecipe[];
  /** How many recipes have every ingredient in the fridge; shown on the dashboard. */
  readyCount?: number;
  search?: RecommendedSearch;
  onOpenRecipe: (id: string) => void;
}) {
  const [shown, setShown] = useState(RECIPES_SHOWN);
  const query = search?.query.trim() ?? "";
  const web = query ? search?.web : null;
  // Homely's matches keep their order (best for you first); online recipes for the search follow.
  const list = query ? [...searchRecipes(recommended, query, NO_FILTERS), ...(web?.recipes ?? [])] : recommended;
  const searchingOnline = web?.status === "loading";
  const canShowMore = list.length > shown || (web?.hasMore ?? false);

  function changeQuery(next: string) {
    search?.onQueryChange(next);
    setShown(RECIPES_SHOWN);
  }

  function showMore() {
    const next = shown + RECIPES_SHOWN * 2;
    // Look up the next online page when what's already loaded is about to run out.
    if (web?.hasMore && list.length < next) web.onLoadMore();
    setShown(next);
  }

  return (
    <section className="panel" aria-labelledby="recommended-title" aria-busy={searchingOnline}>
      <div className="panel-head">
        <div className="panel-title">
          <Icon name="bell" />
          <h2 id="recommended-title">Recommended for you</h2>
        </div>
        <span className="pill">
          {readyCount !== undefined && `${readyCount} ready to cook · `}
          {list.length}
          {web?.hasMore ? "+" : ""} match{list.length === 1 ? "" : "es"}
        </span>
      </div>
      <p className="panel-subtitle">
        {query ? `Recipes for "${query}", best match for you first, then more from the web.` : "Recipes matched to what's in your fridge, best match first."}
      </p>
      {search && (
        <label className="search-box recommended-search" role="search">
          <Icon name="search" size={17} />
          <input
            type="search"
            placeholder="Search recommended recipes…"
            aria-label="Search recommended recipes"
            value={search.query}
            maxLength={80}
            onChange={(event) => changeQuery(event.target.value)}
          />
          {search.query && (
            <button className="search-clear" onClick={() => changeQuery("")} aria-label="Clear search">
              <Icon name="close" size={15} />
            </button>
          )}
        </label>
      )}
      {list.length === 0 ? (
        query ? (
          <div className="empty-state">
            <Icon name="search" size={28} />
            <p>{searchingOnline ? "Searching recipes online…" : `No recipes for "${query}" fit your diet and allergies.`}</p>
            {!searchingOnline && (
              <button className="btn btn-small" onClick={() => changeQuery("")}>
                Clear search
              </button>
            )}
          </div>
        ) : (
          <div className="empty-state">
            <Icon name="info" size={28} />
            No recipes match your current diet and allergy settings. Try adjusting them in Preferences.
          </div>
        )
      ) : (
        <RecipeGrid recipes={list.slice(0, shown)} onOpenRecipe={onOpenRecipe} />
      )}
      {list.length > 0 && searchingOnline && <p className="results-note">Searching recipes online…</p>}
      {web?.status === "error" && <p className="results-note">Couldn't reach the online recipe library, so only Homely's recipes are shown. Check your connection.</p>}
      {canShowMore && (
        <button className="btn load-more" onClick={showMore} disabled={web?.loadingMore}>
          {web?.loadingMore ? "Loading…" : list.length > shown ? `Show more recipes (${list.length - shown} more)` : "Show more recipes"}
        </button>
      )}
    </section>
  );
}
