import { AlarmClock, Check } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as actions from "./actions";
import { AppNav, type Tab } from "./components/AppNav";
import { ConfirmDialog, type ConfirmRequest } from "./components/ConfirmDialog";
import { CookingView } from "./components/CookingView";
import { AiRecipePanel, type GenerationStatus } from "./components/AiRecipePanel";
import { Dashboard, type WebResults } from "./components/Dashboard";
import { RecipeSearchBar } from "./components/RecipeSearchBar";
import { ExploreRecipes } from "./components/ExploreRecipes";
import { FolderPickerDialog } from "./components/FolderPickerDialog";
import { ImportRecipeDialog } from "./components/ImportRecipeDialog";
import { MyRecipesScreen } from "./components/MyRecipesScreen";
import { FridgeScreen, type FilterId } from "./components/FridgeScreen";
import { GroceryScreen } from "./components/GroceryScreen";
import { LogMealDialog } from "./components/LogMealDialog";
import { DayNutritionPanel } from "./components/DayNutritionPanel";
import { NutritionScreen } from "./components/NutritionScreen";
import { ServingsDialog } from "./components/ServingsDialog";
import { OnboardingDialog } from "./components/OnboardingDialog";
import { KitchenSummary } from "./components/KitchenSummary";
import { MealPlanner } from "./components/MealPlanner";
import { DashboardPlan, WeekPlanOverview } from "./components/WeekPlan";
import { PreferencesScreen } from "./components/PreferencesScreen";
import type { Account } from "./components/AuthGate";
import { greeting } from "./greeting";
import { ItemDetailsDialog } from "./components/ItemDetailsDialog";
import { RecipeDialog } from "./components/RecipeDialog";
import { ScanSheet } from "./components/ScanSheet";
import { ShopAlert } from "./components/ShopAlert";
import { NowCookingBar } from "./components/NowCookingBar";
import { SidePanel, TodayGoal } from "./components/SidePanel";
import { markAlerted, timersToAlert, type CookingSession } from "./cooking";
import { RECIPES, type Recipe, type ShoppingPick } from "./data/catalog";
import { generateRecipes, NO_FILTERS, type RecipeFilters } from "./recipeClient";
import { fetchRecipePhotos, needsPhoto } from "./recipePhotos";
import { cachedOnlineLibrary, downloadOnlineLibrary, isStale, readSavedLibrary } from "./onlineLibrary";
import { applyScannedDrafts, type DraftItem } from "./review";
import { allRecipes, findRecipe, onlineExtras } from "./recipeLibrary";
import { estimatesLeftToday, generationsLeftToday, recordGeneration } from "./scanLimit";
import { useAccountUsage, useUsesLeft } from "./useAiUsage";
import { hasActiveFilters, matchesFilters, matchesSearch, searchRecipes } from "./search";
import { estimateFromTable, fetchAiEstimate, readEstimateCache, saveEstimateCache, withEstimate, type NutritionEstimate } from "./webNutrition";
import { lookUpUntil, searchWebRecipes, WEB_PAGE_SIZE, type Shows } from "./webRecipes";
import {
  buildGroceryList,
  exploreRecipes,
  groceryKey,
  learnedCuisines,
  missingIngredientEntries,
  shouldSuggestShopping,
} from "./grocery";
import { hasSavedState, useHomely, type HomelyState } from "./homelyStore";
import { useFridgeSync } from "./useFridgeSync";
import { LoadingPage } from "./components/LoadingPage";
import { dietAllows, expiringItems, rankForYou, scoreRecipes, shoppingSuggestions, type ScoredRecipe } from "./recommend";
import { alertTimerDone } from "./timerAlert";
import { useWakeLock } from "./useWakeLock";
import { formatServings, mealsOn, mealsToReachGoal, nutritionGoals, recipeFor, servingsEaten, totalsFor, wasCooked } from "./nutrition";
import type { FridgeItem, GroceryEntry, MealSlot } from "./types";
import { newId } from "./newId";

const HIGHLIGHT_MS = 4000;
const TOAST_MS = 3500;
const UNDO_TOAST_MS = 7000;
const ALARM_TOAST_MS = 8000;
const CLOCK_TICK_MS = 60_000;
/** How many recipes get a photo looked up at once (the server takes up to 8). */
const PHOTO_BATCH = 4;

const PAGE_TEXT: Record<Tab, [string, string]> = {
  dashboard: ["Good to see you", "Here's what's fresh, what's fading, and what to cook next."],
  recipes: ["My Recipes", "Your favorites, your folders, and recipes of your own."],
  fridge: ["My Fridge", "Track quantity and expiration for everything you have on hand."],
  grocery: ["Grocery list", "Built from what's running low and the meals you make."],
  nutrition: ["My Nutrition", "What you've eaten today, and how it compares to your goals."],
  settings: ["Preferences", "Tell Homely how to tailor recipes and shopping picks for you."],
};

interface Toast {
  message: string;
  /** State to restore if the user taps Undo. */
  undoTo?: HomelyState;
  /** A finished cooking timer: shown longer and in amber so it isn't missed at the stove. */
  alarm?: boolean;
}

interface WebSearchState {
  query: string;
  recipes: Recipe[];
  /** Online recipes that use the searched ingredient, not looked up yet. */
  moreIds: string[];
  status: "loading" | "done" | "error";
  loadingMore: boolean;
}

/** How long typing has to pause before Homely searches online, so each keystroke isn't a request. */
const WEB_SEARCH_DELAY_MS = 400;

/** Which search a batch of AI recipes was made for. */
function generationKey(query: string, filters: RecipeFilters): string {
  return `${query.trim().toLowerCase()}|${JSON.stringify(filters)}`;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

interface AppProps {
  /** Where this account's data is saved; the default is the original, pre-accounts save. */
  storageKey?: string;
  account?: Account;
}

export default function App({ storageKey, account }: AppProps = {}) {
  const [hadSavedData] = useState(() => storageKey !== undefined && hasSavedState(storageKey));
  const { state, saveFailed, getState, replaceState } = useHomely(storageKey);
  const { items, settings, cookLog, grocery, generatedRecipes } = state;
  const [tab, setTab] = useState<Tab>("dashboard");
  const [fridgeFilter, setFridgeFilter] = useState<FilterId>("all");
  const [scanOpen, setScanOpen] = useState(false);
  const [openRecipeId, setOpenRecipeId] = useState<string | null>(null);
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  /** Cooking shows full screen (or a focused panel) when true; minimized to the bar/dock when false. */
  const [cookingExpanded, setCookingExpanded] = useState(true);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  /** The "how much did you eat?" question, and what to do with the answer. */
  const [servingsPrompt, setServingsPrompt] = useState<{
    recipe: Recipe;
    mode: "cooked" | "ate" | "edit";
    initialServings?: number;
    onConfirm: (servings: number) => void;
    onRemove?: () => void;
  } | null>(null);
  const [logMealOpen, setLogMealOpen] = useState(false);
  /** The full-screen meal planner, focused on one meal when opened from an empty slot. */
  const [planner, setPlanner] = useState<{ focus?: { date: string; slot: MealSlot } } | null>(null);
  /** Which week the meal plan shows: 0 is the next 7 days, -1 the 7 before. */
  const [planWeekOffset, setPlanWeekOffset] = useState(0);
  /** True right after the dashboard's "Edit plan", so My Nutrition opens at the meal plan. */
  const [scrollToPlan, setScrollToPlan] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  /** The recipe whose "Save to folder" picker is open. */
  const [folderPickerFor, setFolderPickerFor] = useState<Recipe | null>(null);
  // Dashboard search, and recipes generated for it.
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFilters, setSearchFilters] = useState<RecipeFilters>(NO_FILTERS);
  /** The search inside My Recipes' "Recommended for you". */
  const [recipesQuery, setRecipesQuery] = useState("");
  const [generationStatus, setGenerationStatus] = useState<GenerationStatus>({ kind: "idle" });
  useAccountUsage(account?.cloud);
  const generationsLeft = useUsesLeft(generationsLeftToday);
  /** IDs generated for one search (keyed by the search and filters), shown in the AI panel. */
  const [aiBatch, setAiBatch] = useState<{ key: string; ids: string[] }>({ key: "", ids: [] });
  /** Online recipes for the current search, from TheMealDB. */
  const [webSearch, setWebSearch] = useState<WebSearchState | null>(null);
  /** Homely's AI calorie estimates for online recipes, by recipe ID. */
  const [webEstimates, setWebEstimates] = useState<Record<string, NutritionEstimate>>(() => readEstimateCache());
  /** Online recipes whose AI estimate is on its way. */
  const [estimatingIds, setEstimatingIds] = useState<ReadonlySet<string>>(new Set());
  /** The calendar day whose nutrition panel is open. */
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const selectedMeals = useMemo(() => (selectedDay ? mealsOn(cookLog, selectedDay) : []), [cookLog, selectedDay]);
  const [toast, setToast] = useState<Toast | null>(null);
  const [highlightedIds, setHighlightedIds] = useState<ReadonlySet<string>>(new Set());
  const { status: syncStatus, retry: retrySync } = useFridgeSync({
    cloud: account?.cloud,
    hadSavedData,
    state,
    getState,
    replaceState,
    // Undo restores an earlier state, so it has to learn about these changes too or it would reverse them.
    onRemoteChanges: (apply) => setToast((current) => (current?.undoTo ? { ...current, undoTo: apply(current.undoTo) } : current)),
  });

  /** The current time, for everything that depends on today. Ticks every minute, and every second while a timer runs. */
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => clearInterval(interval);
  }, []);
  // Hundreds of online dishes, kept on this device and refreshed weekly, for variety beyond Homely's own recipes.
  const [onlineLibrary, setOnlineLibrary] = useState<Recipe[]>(() => cachedOnlineLibrary());
  useEffect(() => {
    if (!isStale(readSavedLibrary())) return;
    const controller = new AbortController();
    downloadOnlineLibrary(controller.signal)
      .then(setOnlineLibrary)
      // Offline or the library is down: Homely's own recipes still work, and it tries again next visit.
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  const library = useMemo(() => {
    const own = [...RECIPES, ...generatedRecipes];
    return [...own, ...onlineExtras(own, onlineLibrary)];
  }, [generatedRecipes, onlineLibrary]);
  const recipes = useMemo(() => scoreRecipes(items, settings, now, library), [items, settings, now, library]);
  const todayMeals = mealsOn(cookLog, now);
  const todayTotals = totalsFor(todayMeals);
  const goals = nutritionGoals(settings);
  const shopping = useMemo(() => shoppingSuggestions(items, settings), [items, settings]);
  const { expired, soon } = useMemo(() => expiringItems(items), [items]);
  const groceryList = useMemo(() => buildGroceryList(items, cookLog, grocery), [items, cookLog, grocery]);
  const explore = useMemo(() => exploreRecipes(items, settings, cookLog, now, 4, library), [items, settings, cookLog, now, library]);
  const learned = useMemo(() => learnedCuisines(cookLog), [cookLog]);
  const showShopAlert = shouldSuggestShopping(groceryList, state.shopAlertSnoozedUntil);
  const listedKeys = useMemo(
    () => new Set([...groceryList.auto.map((item) => item.key), ...grocery.added.map((entry) => groceryKey(entry.name))]),
    [groceryList, grocery.added],
  );
  const searching = searchQuery.trim().length > 0 || hasActiveFilters(searchFilters);
  const searchKey = generationKey(searchQuery, searchFilters);
  // My Recipes asks the AI for recipes from the fridge alone, with no search or filters.
  const aiKey = tab === "recipes" ? generationKey("", NO_FILTERS) : searchKey;
  const aiBatchRecipes = aiBatch.key === aiKey ? aiBatch.ids.map((id) => recipes.find((recipe) => recipe.id === id)).filter((recipe) => recipe !== undefined) : [];
  // Recipes showing in the AI section aren't repeated in the other dashboard sections (Dev's request).
  const shownInAiSection = new Set(aiBatchRecipes.map((recipe) => recipe.id));
  const notInAiSection = <T extends { id: string }>(list: T[]) => list.filter((recipe) => !shownInAiSection.has(recipe.id));
  const recommendedForYou = rankForYou(notInAiSection(recipes), settings);
  const searchResults = useMemo(
    () => (searching ? searchRecipes(recipes, searchQuery, searchFilters) : null),
    [searching, recipes, searchQuery, searchFilters],
  );
  // Online recipes are looked up for whichever search is on screen: My Recipes' own, or the dashboard's (with its filters).
  const webQuery = tab === "recipes" ? recipesQuery : searchQuery;
  const webFilters = tab === "recipes" ? NO_FILTERS : searchFilters;
  // Online results belong to the search that asked for them, so a stale answer never shows under a new search.
  const web = webSearch && webSearch.query === webQuery.trim() ? webSearch : null;
  // Online recipes with calories filled in: Homely's AI estimate when there is one, otherwise a rough one from the ingredient table.
  const webRecipes = useMemo(() => {
    if (!web) return [];
    const homelyNames = new Set(library.map((recipe) => recipe.name.toLowerCase()));
    return web.recipes
      .filter((recipe) => !homelyNames.has(recipe.name.toLowerCase()))
      .map((recipe) => (webEstimates[recipe.id] ? withEstimate(recipe, webEstimates[recipe.id], "ai") : withEstimate(recipe, estimateFromTable(recipe), "table")));
  }, [web, library, webEstimates]);
  const webResults = useMemo(
    () => searchRecipes(scoreRecipes(items, settings, now, webRecipes), webQuery, webFilters),
    [webRecipes, items, settings, now, webQuery, webFilters],
  );
  const webForSearch: WebResults | null = web && {
    recipes: webResults,
    status: web.status,
    hasMore: web.moreIds.length > 0,
    loadingMore: web.loadingMore,
    onLoadMore: handleLoadMoreWeb,
  };
  const openRecipe = recipes.find((recipe) => recipe.id === openRecipeId) ?? webResults.find((recipe) => recipe.id === openRecipeId);
  /** A recipe by ID, including online ones still only in the search results. */
  function recipeById(id: string) {
    return findRecipe(id) ?? webRecipes.find((recipe) => recipe.id === id);
  }
  /** Scored recipes for these IDs, in order, leaving out any no longer in Homely or hidden by the user's diet. */
  function lookUp(ids: string[]): ScoredRecipe[] {
    return ids.map((id) => recipes.find((recipe) => recipe.id === id) ?? webResults.find((recipe) => recipe.id === id)).filter((recipe) => recipe !== undefined);
  }
  const recentlyCookedIds = [...new Set(cookLog.filter((entry) => entry.cooked !== false).map((entry) => entry.recipeId).reverse())].slice(0, actions.RECENTLY_VIEWED_KEPT);
  const cooking = state.cooking;
  const cookingRecipe = cooking ? recipes.find((recipe) => recipe.id === cooking.recipeId) : undefined;

  // Which online recipes the user would see, so a page of results isn't mostly hidden by their diet or allergies.
  const showsWebRecipe = useRef<Shows>(() => true);
  useEffect(() => {
    const homelyNames = new Set(library.map((recipe) => recipe.name.toLowerCase()));
    showsWebRecipe.current = (recipe) =>
      !homelyNames.has(recipe.name.toLowerCase()) &&
      dietAllows(recipe, settings.diet) &&
      !recipe.allergens.some((allergen) => settings.allergies.includes(allergen)) &&
      matchesSearch(recipe, webQuery) &&
      matchesFilters(recipe, webFilters);
  });

  useEffect(() => {
    const query = webQuery.trim();
    if (!query) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setWebSearch({ query, recipes: [], moreIds: [], status: "loading", loadingMore: false });
      searchWebRecipes(query, (recipe) => showsWebRecipe.current(recipe), controller.signal)
        .then((page) => setWebSearch({ query, ...page, status: "done", loadingMore: false }))
        .catch(() => {
          if (!controller.signal.aborted) setWebSearch({ query, recipes: [], moreIds: [], status: "error", loadingMore: false });
        });
    }, WEB_SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [webQuery]);

  /** Opens a recipe. An online one also asks Homely's AI for its calories, once per recipe (saved recipes keep theirs). */
  function handleOpenRecipe(id: string) {
    setOpenRecipeId(id);
    replaceState(actions.viewRecipe(state, id));
    const recipe = webRecipes.find((candidate) => candidate.id === id);
    if (!recipe || webEstimates[id] || estimatingIds.has(id) || findRecipe(id) || estimatesLeftToday() === 0) return;
    setEstimatingIds((current) => new Set(current).add(id));
    fetchAiEstimate(recipe).then((estimate) => {
      setEstimatingIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
      if (!estimate) return;
      setWebEstimates((current) => {
        const next = { ...current, [id]: estimate };
        saveEstimateCache(next);
        return next;
      });
    });
  }

  async function handleLoadMoreWeb() {
    if (!web || web.loadingMore || web.moreIds.length === 0) return;
    const { query, moreIds } = web;
    const forThisSearch = (update: (current: WebSearchState) => WebSearchState) =>
      setWebSearch((current) => (current && current.query === query ? update(current) : current));
    forThisSearch((current) => ({ ...current, loadingMore: true }));
    try {
      const more = await lookUpUntil(moreIds, showsWebRecipe.current, WEB_PAGE_SIZE);
      forThisSearch((current) => ({ ...current, recipes: [...current.recipes, ...more.recipes], moreIds: more.moreIds, loadingMore: false }));
    } catch {
      forThisSearch((current) => ({ ...current, loadingMore: false, status: "error" }));
    }
  }

  // The clock only ticks while a cooking timer is running, so the app isn't re-rendering every second for nothing.
  const timersRunning = cooking?.timers.some((timer) => !timer.alerted) ?? false;
  useWakeLock(cooking !== null);
  const cookingMode = !cooking || !cookingRecipe ? "none" : cookingExpanded ? "full" : "mini";
  const latest = useRef({ state, replaceState, cookingName: cookingRecipe?.name });
  useEffect(() => {
    latest.current = { state, replaceState, cookingName: cookingRecipe?.name };
  });
  // AI-made and typed-in recipes get a real photo, looked up once per recipe, a few at a time.
  const photoLookups = useRef(new Set<string>());
  const [photoRound, setPhotoRound] = useState(0);
  useEffect(() => {
    const missing = generatedRecipes.filter((recipe) => needsPhoto(recipe) && !photoLookups.current.has(recipe.id)).slice(0, PHOTO_BATCH);
    if (missing.length === 0) return;
    for (const recipe of missing) photoLookups.current.add(recipe.id);
    fetchRecipePhotos(missing.map((recipe) => recipe.name))
      .then((photos) => {
        const found = Object.fromEntries(missing.flatMap((recipe, index) => (photos[index] ? [[recipe.id, photos[index]]] : [])));
        const { state: latestState, replaceState: save } = latest.current;
        save(actions.setRecipePhotos(latestState, found));
        setPhotoRound((round) => round + 1);
      })
      // No photo is fine: the recipe keeps its plain tile. Not retried until the app is reopened.
      .catch(() => {});
  }, [generatedRecipes, photoRound]);
  useEffect(() => {
    if (!timersRunning) return;
    const interval = setInterval(() => {
      const current = new Date();
      setNow(current);
      const { state: latestState, replaceState: save, cookingName } = latest.current;
      const session = latestState.cooking;
      if (!session) return;
      const due = timersToAlert(session, current);
      if (due.length === 0) return;
      alertTimerDone();
      save(actions.updateCooking(latestState, markAlerted(session, due.map((timer) => timer.stepIndex))));
      setToast({ message: `Timer done: step ${due[0].stepIndex + 1} of ${cookingName ?? "your recipe"}`, alarm: true });
    }, 1000);
    return () => clearInterval(interval);
  }, [timersRunning]);
  const openItem = items.find((item) => item.id === openItemId);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.alarm ? ALARM_TOAST_MS : toast.undoTo ? UNDO_TOAST_MS : TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (highlightedIds.size === 0) return;
    const timer = setTimeout(() => setHighlightedIds(new Set()), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlightedIds]);

  const openScan = useCallback(() => setScanOpen(true), []);
  const closeScan = useCallback(() => setScanOpen(false), []);
  const closeRecipe = useCallback(() => setOpenRecipeId(null), []);

  /** Plain navigation always opens My Fridge on "All", and every tab starts at the top. */
  function changeTab(next: Tab) {
    setFridgeFilter("all");
    setScrollToPlan(false);
    setTab(next);
    window.scrollTo({ top: 0 });
  }

  /** The dashboard's "Edit plan" goes to My Nutrition, where the meal plan lives. */
  function showMealPlan() {
    setPlanWeekOffset(0);
    setScrollToPlan(true);
    setTab("nutrition");
  }

  /** A dashboard card opens My Fridge already filtered to the items it counted. */
  function showFridge(filter: FilterId) {
    setFridgeFilter(filter);
    setTab("fridge");
    window.scrollTo({ top: 0 });
  }
  const showMessage = (message: string) => setToast({ message });

  function addToFridge(newItems: FridgeItem[], message: string) {
    replaceState(actions.addItems(state, newItems));
    setHighlightedIds(new Set(newItems.map((item) => item.id)));
    showMessage(message);
  }

  /** Adds what a scan found; food a fridge scan matched to an item already in the fridge updates that item. */
  function handleScanned(drafts: DraftItem[]) {
    setScanOpen(false);
    setTab("fridge");
    const { items: nextItems, added, updated } = applyScannedDrafts(state.items, drafts);
    replaceState({ ...state, items: nextItems });
    setHighlightedIds(new Set([...added, ...updated].map((item) => item.id)));
    const parts = [added.length > 0 && `added ${plural(added.length, "item")}`, updated.length > 0 && `updated ${plural(updated.length, "item")}`].filter(Boolean);
    const sentence = parts.join(" and ");
    showMessage(`${sentence.charAt(0).toUpperCase()}${sentence.slice(1)} in your fridge`);
  }

  function addToGroceryList(entries: GroceryEntry[], message: string, amounts: Record<string, number> = {}) {
    replaceState(actions.addGroceryEntries(state, entries, amounts));
    showMessage(message);
  }

  /** "Create recipes": asks Gemini for recipes matching the search, then saves them to the library. */
  async function handleGenerate(query: string, filters: RecipeFilters) {
    if (generationsLeftToday() === 0) return;
    const key = generationKey(query, filters);
    setGenerationStatus({ kind: "loading" });
    try {
      const avoidNames = allRecipes().map((recipe) => recipe.name);
      const created = await generateRecipes(query, filters, state.items, settings, avoidNames);
      recordGeneration();
      // Generating can take a minute, so save into the latest state, not the one from when it started.
      const { state: current, replaceState: save } = latest.current;
      save(actions.addGeneratedRecipes(current, created));
      const ids = created.map((recipe) => recipe.id);
      setAiBatch((previous) => ({ key, ids: previous.key === key ? [...previous.ids, ...ids] : ids }));
      setGenerationStatus({ kind: "idle" });
    } catch (error) {
      setGenerationStatus({ kind: "error", message: error instanceof Error ? error.message : "Something went wrong." });
    }
  }

  function handleAddPick(pick: ShoppingPick) {
    addToGroceryList([{ id: newId(), name: pick.name, category: pick.category, reason: pick.reason }], `Added ${pick.name} to your grocery list`);
  }

  /** Puts a recipe's missing ingredients on the grocery list, skipping ones already there, with an Undo. */
  function handleAddMissing(recipe: ScoredRecipe) {
    const entries = missingIngredientEntries(recipe).filter((entry) => !listedKeys.has(groceryKey(entry.name)));
    if (entries.length === 0) {
      showMessage(`Everything ${recipe.name} needs is already on your grocery list`);
      return;
    }
    const alreadyListed = recipe.missing.length - entries.length;
    const note = alreadyListed > 0 ? ` (${alreadyListed} already on it)` : "";
    changeWithUndo(actions.addGroceryEntries(state, entries), `Added ${plural(entries.length, "ingredient")} for ${recipe.name} to your grocery list${note}`);
  }

  function loggedMessage(recipe: Recipe, used: string[], servings: number): string {
    const usedText = used.length > 0 ? ` Used ${used.slice(0, 3).join(", ")}${used.length > 3 ? ` +${used.length - 3} more` : ""}.` : "";
    const eaten =
      servings === 0
        ? "as cooked for others"
        : `· ${formatServings(servings)} serving${servings > 1 ? "s" : ""} (${Math.round(recipe.calories * servings)} kcal)`;
    return `Logged ${recipe.name} ${eaten}.${usedText}`;
  }

  /** "I made this": ask how much was eaten, then log it and use the ingredients. */
  function handleCook(recipeId: string) {
    const recipe = recipeById(recipeId);
    if (!recipe) return;
    setOpenRecipeId(null);
    setServingsPrompt({
      recipe,
      mode: "cooked",
      onConfirm: (servings) => {
        setServingsPrompt(null);
        const { state: next, used } = actions.cookRecipe(actions.saveWebRecipe(state, recipe), recipe, new Date(), servings);
        changeWithUndo(next, loggedMessage(recipe, used, servings));
      },
    });
  }

  function handleLogMealPick(recipe: Recipe) {
    setLogMealOpen(false);
    setServingsPrompt({
      recipe,
      mode: "ate",
      onConfirm: (servings) => {
        setServingsPrompt(null);
        changeWithUndo(actions.logMealEaten(state, recipe, servings), `Logged ${recipe.name} · ${formatServings(servings)} serving${servings > 1 ? "s" : ""}`);
      },
    });
  }

  function handleEditMeal(id: string) {
    const entry = cookLog.find((meal) => meal.id === id);
    const recipe = entry && recipeFor(entry);
    if (!entry || !recipe) return;
    setServingsPrompt({
      recipe,
      mode: "edit",
      initialServings: servingsEaten(entry),
      onConfirm: (servings) => {
        setServingsPrompt(null);
        replaceState(actions.updateMealServings(state, id, servings));
        showMessage(`Updated ${recipe.name}`);
      },
      onRemove: () => {
        setServingsPrompt(null);
        changeWithUndo(actions.removeMeal(state, id), `Removed ${recipe.name} from your log`);
      },
    });
  }

  function handleStartCooking(recipeId: string) {
    const recipe = recipeById(recipeId);
    if (!recipe) return;
    setOpenRecipeId(null);
    setCookingExpanded(true);
    if (cooking?.recipeId === recipe.id) return; // "Resume cooking": just reopen it.
    if (cooking && cookingRecipe) {
      // One recipe at a time: ask before throwing away the current session.
      setConfirmRequest({
        title: `Stop cooking ${cookingRecipe.name}?`,
        note: `You'll start ${recipe.name} from step 1. Your place and timers in ${cookingRecipe.name} will be cleared.`,
        confirmLabel: `Switch to ${recipe.name}`,
        confirmIcon: "clock",
        onConfirm: () => {
          setConfirmRequest(null);
          replaceState(actions.startCooking(actions.saveWebRecipe(state, recipe), recipe));
        },
      });
      return;
    }
    replaceState(actions.startCooking(actions.saveWebRecipe(state, recipe), recipe));
  }

  function handleCookingChange(session: CookingSession) {
    setNow(new Date());
    replaceState(actions.updateCooking(state, session));
  }

  /** "Done cooking": ask how much was eaten; cancelling keeps the cooking session open. */
  function handleDoneCooking() {
    if (!cookingRecipe) return;
    const recipe = cookingRecipe;
    setServingsPrompt({
      recipe,
      mode: "cooked",
      onConfirm: (servings) => {
        setServingsPrompt(null);
        const { state: next, used } = actions.finishCooking(state, recipe, new Date(), servings);
        changeWithUndo(next, loggedMessage(recipe, used, servings));
      },
    });
  }

  function handleFinishShopping() {
    const { state: next, boughtCount } = actions.finishShopping(state, groceryList);
    changeWithUndo(next, `Added ${plural(boughtCount, "item")} to your fridge`);
  }

  /** Applies a change with an Undo in the toast. */
  function changeWithUndo(next: HomelyState, message: string) {
    replaceState(next);
    setToast({ message, undoTo: state });
  }

  /** Asks first, then removes and offers Undo, for anything that clears several items at once. */
  function confirmThenClear(request: Omit<ConfirmRequest, "onConfirm">, next: HomelyState, message: string) {
    setConfirmRequest({
      ...request,
      onConfirm: () => {
        setConfirmRequest(null);
        changeWithUndo(next, message);
      },
    });
  }

  function confirmDeleteAccount() {
    setConfirmRequest({
      title: "Delete your account?",
      names: ["Your sign-in", "Your fridge and preferences, on every device", "Recipes, meals, and grocery list on this device"],
      note: "This deletes them for good. It can't be undone.",
      confirmLabel: "Delete my account",
      onConfirm: () => {
        setConfirmRequest(null);
        showMessage("Deleting your account…");
        void account?.onDelete?.().then((deleted) => {
          if (!deleted) showMessage("Couldn't delete your account. Check your connection and try again.");
        });
      },
    });
  }

  function handleClearFridge(ids: string[], label: string) {
    const remove = new Set(ids);
    confirmThenClear(
      {
        title: `${label}?`,
        names: items.filter((item) => remove.has(item.id)).map((item) => item.name),
        confirmLabel: `Clear ${plural(ids.length, "item")}`,
      },
      actions.removeItems(state, ids),
      `Cleared ${plural(ids.length, "item")} from your fridge`,
    );
  }

  function handleClearList() {
    const names = [...groceryList.auto.map((item) => item.name), ...groceryList.added.map((entry) => entry.name)];
    confirmThenClear(
      {
        title: "Clear your grocery list?",
        names,
        note: "Items Homely added because you're running low will stay off the list for a week.",
        confirmLabel: `Clear ${plural(names.length, "item")}`,
      },
      actions.clearGroceryList(state, groceryList),
      "Cleared your grocery list",
    );
  }

  function handleClearChecked() {
    const checked = new Set(grocery.checked);
    const names = [
      ...groceryList.auto.filter((item) => checked.has(item.key)).map((item) => item.name),
      ...groceryList.added.filter((entry) => checked.has(groceryKey(entry.name))).map((entry) => entry.name),
    ];
    confirmThenClear(
      {
        title: `Clear ${plural(names.length, "checked item")}?`,
        names,
        note: "They'll be removed from the list without being added to your fridge.",
        confirmLabel: `Clear ${plural(names.length, "item")}`,
      },
      actions.clearCheckedGroceries(state, groceryList),
      `Cleared ${plural(names.length, "checked item")}`,
    );
  }

  function undo() {
    if (toast?.undoTo) replaceState(toast.undoTo);
    setToast(null);
  }

  const [pageTitle, subtitle] = PAGE_TEXT[tab];
  const title = tab === "dashboard" ? greeting(account?.name ?? "") : pageTitle;
  const timesCooked = (id: string) => cookLog.filter((entry) => entry.recipeId === id && wasCooked(entry)).length;

  if (syncStatus === "loading" || syncStatus === "loadFailed") {
    return <LoadingPage message="Getting your fridge…" failed={syncStatus === "loadFailed"} onRetry={() => void retrySync()} onSignOut={account?.onSignOut} />;
  }

  return (
    <div className={`app-layout tab-${tab} cooking-${cookingMode}`}>
      <AppNav
        tab={tab}
        onTabChange={changeTab}
        onScan={openScan}
        alertCount={expired.length + soon.length}
        groceryCount={showShopAlert ? groceryList.remaining : 0}
        settings={settings}
        onSignOut={account?.onSignOut}
      />

      <div className="main-area">
        <header className="topbar">
          <h1>{title}</h1>
          <p className="topbar-subtitle">{subtitle}</p>
        </header>

        {/* On phones the side panel sits below everything, so the dashboard also shows today's progress up here. */}
        {tab === "dashboard" && !cooking && (
          <div className="phone-today">
            <TodayGoal settings={settings} today={todayTotals} goals={goals} onOpen={() => changeTab("nutrition")} />
          </div>
        )}

        {saveFailed && (
          <p className="warning-banner" role="alert">
            Your browser isn't letting Homely save. Changes will be lost when you close this page.
          </p>
        )}

        {syncStatus === "waiting" && (
          <p className="warning-banner" role="alert">
            Your latest changes are only on this device for now. Homely will keep trying to save them to your account.
          </p>
        )}

        <div className="content-row">
          <main className="main-column">
            <AnimatePresence mode="wait">
              <motion.div
                key={tab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
              >
                {tab === "dashboard" && (
                  <Dashboard
                    items={items}
                    recipes={recipes}
                    recommended={recommendedForYou}
                    onOpenRecipe={handleOpenRecipe}
                    onScan={openScan}
                    onShowFridge={showFridge}
                    onFindRecipes={(ingredient) => {
                      setSearchQuery(ingredient);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    summary={
                      <KitchenSummary
                        items={items}
                        toBuy={groceryList.toBuy}
                        onShowFridge={showFridge}
                        onOpenGrocery={() => changeTab("grocery")}
                      />
                    }
                    mealPlan={
                      <DashboardPlan items={items} plan={state.mealPlan} cookLog={cookLog} today={now} onEdit={showMealPlan} onOpenRecipe={handleOpenRecipe} />
                    }
                    shopAlert={
                      showShopAlert && (
                        <ShopAlert
                          remaining={groceryList.remaining}
                          onOpenList={() => setTab("grocery")}
                          onSnooze={() => replaceState(actions.snoozeShopAlert(state))}
                        />
                      )
                    }
                    explore={
                      <ExploreRecipes suggestions={explore.filter((suggestion) => !shownInAiSection.has(suggestion.recipe.id)).slice(0, 2)} onOpenRecipe={handleOpenRecipe} onAddMissing={handleAddMissing} />
                    }
                    search={
                      <RecipeSearchBar query={searchQuery} filters={searchFilters} onQueryChange={setSearchQuery} onFiltersChange={setSearchFilters} />
                    }
                    searchResults={searchResults && notInAiSection(searchResults)}
                    web={webForSearch}
                    searchQuery={searchQuery}
                    aiPanel={
                      <AiRecipePanel
                        query={searchQuery}
                        status={generationStatus}
                        batch={aiBatchRecipes}
                        generationsLeft={generationsLeft}
                        onGenerate={() => void handleGenerate(searchQuery, searchFilters)}
                        onOpenRecipe={handleOpenRecipe}
                      />
                    }
                  />
                )}
                {tab === "recipes" && (
                  <MyRecipesScreen
                    favorites={lookUp(state.favorites)}
                    recentlyCooked={lookUp(recentlyCookedIds)}
                    recentlyViewed={lookUp(state.recentlyViewed)}
                    folders={state.folders.map((folder) => ({ ...folder, recipes: lookUp(folder.recipeIds) }))}
                    recommended={recommendedForYou}
                    recommendedSearch={{ query: recipesQuery, onQueryChange: setRecipesQuery, web: recipesQuery.trim() ? webForSearch : null }}
                    allRecipes={recipes}
                    onOpenRecipe={handleOpenRecipe}
                    onAddRecipes={(target, added) => {
                      replaceState(actions.addRecipesTo(state, target, added));
                      const folderName = target === "favorites" ? "Favorites" : state.folders.find((folder) => folder.id === target.folderId)?.name;
                      showMessage(`Added ${added.length} recipe${added.length === 1 ? "" : "s"} to ${folderName ?? "the folder"}`);
                    }}
                    settings={settings}
                    onCreateFolder={(name, description) => {
                      replaceState(actions.createFolder(state, name, undefined, description));
                      showMessage(`Made the folder ${name.trim()}`);
                    }}
                    onEditFolder={(id, name, description) => {
                      replaceState(actions.editFolder(state, id, name, description));
                      showMessage("Saved the folder");
                    }}
                    onDeleteFolder={(id) => {
                      const folder = state.folders.find((candidate) => candidate.id === id);
                      changeWithUndo(actions.deleteFolder(state, id), `Deleted the folder ${folder?.name ?? ""}. Its recipes are still in Homely.`);
                    }}
                    onImport={() => setImportOpen(true)}
                  />
                )}
                {tab === "fridge" && (
                  <FridgeScreen
                    items={items}
                    highlightedIds={highlightedIds}
                    onRemove={(id) => replaceState(actions.removeItem(state, id))}
                    onAdjustQuantity={(id, delta) => replaceState(actions.adjustQuantity(state, id, delta))}
                    onAdd={(newItems) => addToFridge(newItems, `Added ${newItems[0].name} to your fridge`)}
                    onScan={openScan}
                    onOpenItem={setOpenItemId}
                    onClear={handleClearFridge}
                    initialFilter={fridgeFilter}
                  />
                )}
                {tab === "nutrition" && (
                  <NutritionScreen
                    cookLog={cookLog}
                    settings={settings}
                    today={now}
                    onLogMeal={() => setLogMealOpen(true)}
                    onEditMeal={handleEditMeal}
                    onBrowseRecipes={() => changeTab("dashboard")}
                    onSelectDay={setSelectedDay}
                    mealPlan={
                      <WeekPlanOverview
                        items={items}
                        plan={state.mealPlan}
                        cookLog={cookLog}
                        today={now}
                        weekOffset={planWeekOffset}
                        onWeekChange={setPlanWeekOffset}
                        onEdit={(focus) => setPlanner({ focus })}
                        onOpenRecipe={handleOpenRecipe}
                        scrollIntoView={scrollToPlan}
                      />
                    }
                  />
                )}
                {tab === "grocery" && (
                  <GroceryScreen
                    list={groceryList}
                    checked={grocery.checked}
                    amounts={grocery.amounts ?? {}}
                    items={items}
                    onAmountChange={(key, amount) => replaceState(actions.setGroceryAmount(state, key, amount))}
                    onCheckAll={(checkAll) => replaceState(actions.setAllGroceriesChecked(state, groceryList, checkAll))}
                    explore={explore}
                    onToggle={(key) => replaceState(actions.toggleGroceryChecked(state, key))}
                    onHideSuggestion={(key) => replaceState(actions.hideSuggestion(state, key))}
                    onRemoveEntry={(id) => replaceState(actions.removeGroceryEntry(state, id))}
                    onAddEntry={(entry, amount) => addToGroceryList([entry], `Added ${amount > 1 ? `${amount} ` : ""}${entry.name} to your grocery list`, { [groceryKey(entry.name)]: amount })}
                    onFinishShopping={handleFinishShopping}
                    onClearList={handleClearList}
                    onClearChecked={handleClearChecked}
                    onOpenRecipe={handleOpenRecipe}
                    onAddMissing={handleAddMissing}
                    onScan={openScan}
                  />
                )}
                {tab === "settings" && (
                  <PreferencesScreen
                    settings={settings}
                    account={account}
                    onDeleteAccount={account?.onDelete && confirmDeleteAccount}
                    learned={learned}
                    onSave={(next) => {
                      replaceState(actions.saveSettings(state, next));
                      showMessage("Preferences saved");
                    }}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>

          {cookingMode === "mini" && cooking && cookingRecipe ? (
            // On laptops a minimized cooking session docks here, in place of the shopping column.
            <AnimatePresence>
              <CookingView
                key="cooking-dock"
                variant="docked"
                recipe={cookingRecipe}
                session={cooking}
                now={now}
                onChange={handleCookingChange}
                onDone={handleDoneCooking}
                onStop={() => replaceState(actions.updateCooking(state, null))}
                onMinimize={() => setCookingExpanded(false)}
                onExpand={() => setCookingExpanded(true)}
              />
            </AnimatePresence>
          ) : (
            tab !== "settings" && (
              <SidePanel
                settings={settings}
                shopping={shopping}
                toBuy={groceryList.toBuy}
                onOpenGroceryList={tab === "grocery" ? undefined : () => setTab("grocery")}
                listedKeys={listedKeys}
                onAddPick={handleAddPick}
                today={todayTotals}
                goals={goals}
                onOpenNutrition={() => changeTab("nutrition")}
                goalMeals={tab === "nutrition" ? mealsToReachGoal(recipes, todayTotals, goals, settings.goals, new Set(todayMeals.map((meal) => meal.recipeId))) : undefined}
                onOpenRecipe={handleOpenRecipe}
                belowGoal={
                  tab === "recipes" && (
                    <AiRecipePanel
                      query=""
                      status={generationStatus}
                      batch={aiBatchRecipes}
                      generationsLeft={generationsLeft}
                      onGenerate={() => void handleGenerate("", NO_FILTERS)}
                      onOpenRecipe={handleOpenRecipe}
                    />
                  )
                }
              />
            )
          )}
        </div>
      </div>

      <AnimatePresence>
        {!state.onboarded && (
          <OnboardingDialog
            key="onboarding"
            offerSample={items.length === 0}
            onFinish={(nextSettings, loadSample) => replaceState(actions.finishOnboarding(state, nextSettings, loadSample))}
          />
        )}
        {scanOpen && <ScanSheet key="scan" items={items} onClose={closeScan} onAdd={handleScanned} />}
        {confirmRequest && <ConfirmDialog key="confirm" request={confirmRequest} onCancel={() => setConfirmRequest(null)} />}
        {selectedDay && (
          <DayNutritionPanel
            key="day-panel"
            day={selectedDay}
            today={now}
            meals={selectedMeals}
            totals={totalsFor(selectedMeals)}
            goals={goals}
            onEditMeal={handleEditMeal}
            onClose={() => setSelectedDay(null)}
          />
        )}
        {planner && (
          <MealPlanner
            key="planner"
            items={items}
            plan={state.mealPlan}
            cookLog={cookLog}
            settings={settings}
            today={now}
            weekOffset={planWeekOffset}
            onWeekChange={setPlanWeekOffset}
            initialFocus={planner.focus}
            onChange={(next) => replaceState(actions.setMealPlan(state, next))}
            onOpenRecipe={handleOpenRecipe}
            // Escape closes the recipe on top first; the planner stays open under it.
            onClose={() => !openRecipeId && setPlanner(null)}
          />
        )}
        {logMealOpen && <LogMealDialog key="log-meal" onPick={handleLogMealPick} onCancel={() => setLogMealOpen(false)} />}
        {servingsPrompt && (
          <ServingsDialog
            key={`servings-${servingsPrompt.recipe.id}-${servingsPrompt.mode}`}
            recipe={servingsPrompt.recipe}
            mode={servingsPrompt.mode}
            initialServings={servingsPrompt.initialServings}
            onConfirm={servingsPrompt.onConfirm}
            onCancel={() => setServingsPrompt(null)}
            onRemove={servingsPrompt.onRemove}
          />
        )}
        {openItem && (
          <ItemDetailsDialog
            key={`item-${openItem.id}`}
            item={openItem}
            onClose={() => setOpenItemId(null)}
            onSave={(updated) => {
              replaceState(actions.updateItem(state, updated));
              setOpenItemId(null);
              showMessage(`Saved ${openItem.name}`);
            }}
          />
        )}
        {openRecipe && (
          <RecipeDialog
            key="recipe"
            recipe={openRecipe}
            timesCooked={timesCooked(openRecipe.id)}
            onClose={closeRecipe}
            onCook={() => handleCook(openRecipe.id)}
            onStartCooking={() => handleStartCooking(openRecipe.id)}
            cookingThis={cooking?.recipeId === openRecipe.id}
            estimatingCalories={estimatingIds.has(openRecipe.id)}
            isFavorite={state.favorites.includes(openRecipe.id)}
            onToggleFavorite={() => {
              const favorite = !state.favorites.includes(openRecipe.id);
              replaceState(actions.toggleFavorite(state, recipeById(openRecipe.id) ?? openRecipe));
              showMessage(favorite ? `Added ${openRecipe.name} to Favorites` : `Removed ${openRecipe.name} from Favorites`);
            }}
            folderCount={state.folders.filter((folder) => folder.recipeIds.includes(openRecipe.id)).length}
            onSaveToFolder={() => setFolderPickerFor(recipeById(openRecipe.id) ?? openRecipe)}
            missingOnList={openRecipe.missing.filter((ingredient) => listedKeys.has(groceryKey(ingredient))).length}
            onAddMissing={() => handleAddMissing(openRecipe)}
          />
        )}
        {folderPickerFor && (
          <FolderPickerDialog
            key="folder-picker"
            recipeName={folderPickerFor.name}
            recipeId={folderPickerFor.id}
            folders={state.folders}
            onToggle={(folderId) => replaceState(actions.toggleInFolder(state, folderId, folderPickerFor))}
            onCreate={(name) => {
              const folderId = newId();
              replaceState(actions.toggleInFolder(actions.createFolder(state, name, folderId), folderId, folderPickerFor));
            }}
            onClose={() => setFolderPickerFor(null)}
          />
        )}
        {importOpen && (
          <ImportRecipeDialog
            key="import"
            onSave={(recipe) => {
              setImportOpen(false);
              replaceState(actions.addOwnRecipe(state, recipe));
              showMessage(`Saved ${recipe.name} to your recipes`);
              setOpenRecipeId(recipe.id);
            }}
            onClose={() => setImportOpen(false)}
          />
        )}
        {cookingMode === "full" && cooking && cookingRecipe && (
          <CookingView
            key="cooking"
            variant="full"
            recipe={cookingRecipe}
            session={cooking}
            now={now}
            onChange={handleCookingChange}
            onDone={handleDoneCooking}
            onStop={() => replaceState(actions.updateCooking(state, null))}
            onMinimize={() => setCookingExpanded(false)}
            onExpand={() => setCookingExpanded(true)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {cookingMode === "mini" && cooking && cookingRecipe && (
          <NowCookingBar key="now-cooking" recipe={cookingRecipe} session={cooking} now={now} onOpen={() => setCookingExpanded(true)} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            className={`toast ${toast.alarm ? "toast-alarm" : ""}`}
            role="status"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
          >
            <span className="toast-text">
              {toast.alarm ? <AlarmClock size={16} strokeWidth={2} aria-hidden="true" /> : <Check size={16} strokeWidth={2.25} aria-hidden="true" />}
              {toast.message}
            </span>
            {toast.undoTo && (
              <button className="toast-undo" onClick={undo}>
                Undo
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
