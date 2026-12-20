import { toDateString } from "./expiry";

/**
 * Daily limits on the features that use the free Gemini quota. Stored in the
 * browser, so they keep honest users and classmates within the quota rather
 * than stopping someone determined to get around them.
 */

interface DailyCount {
  date: string;
  count: number;
}

function readCount(key: string, storage: Storage | undefined): DailyCount | null {
  try {
    const parsed = JSON.parse(storage?.getItem(key) ?? "null") as Partial<DailyCount> | null;
    if (typeof parsed?.date === "string" && typeof parsed.count === "number") return { date: parsed.date, count: parsed.count };
  } catch {
    // Unreadable data counts as nothing used yet.
  }
  return null;
}

function leftToday(key: string, limit: number, today: Date, storage: Storage | undefined): number {
  const saved = readCount(key, storage);
  const used = saved?.date === toDateString(today) ? saved.count : 0;
  return Math.max(0, limit - used);
}

function recordUse(key: string, today: Date, storage: Storage | undefined): void {
  const date = toDateString(today);
  const saved = readCount(key, storage);
  const count = (saved?.date === date ? saved.count : 0) + 1;
  try {
    storage?.setItem(key, JSON.stringify({ date, count }));
  } catch {
    // If the browser won't save, the limit simply can't be tracked.
  }
}

export const DAILY_SCAN_LIMIT = 10;
// Named before the app was renamed Homely; changing it would reset everyone's scan count.
const SCAN_KEY = "larder.scans.v1";

export function scansLeftToday(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): number {
  return leftToday(SCAN_KEY, DAILY_SCAN_LIMIT, today, storage);
}

export function recordScan(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): void {
  recordUse(SCAN_KEY, today, storage);
}

/** Each generation creates up to 4 recipes. */
export const DAILY_GENERATION_LIMIT = 10;
const GENERATION_KEY = "homely.generations.v1";

export function generationsLeftToday(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): number {
  return leftToday(GENERATION_KEY, DAILY_GENERATION_LIMIT, today, storage);
}

export function recordGeneration(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): void {
  recordUse(GENERATION_KEY, today, storage);
}

/** Calorie estimates for online recipes are small requests, so they get a more generous limit of their own. */
export const DAILY_ESTIMATE_LIMIT = 30;
const ESTIMATE_KEY = "homely.estimates.v1";

export function estimatesLeftToday(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): number {
  return leftToday(ESTIMATE_KEY, DAILY_ESTIMATE_LIMIT, today, storage);
}

export function recordEstimate(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): void {
  recordUse(ESTIMATE_KEY, today, storage);
}

/** Importing a recipe from a screenshot, website, or video. */
export const DAILY_IMPORT_LIMIT = 10;
const IMPORT_KEY = "homely.imports.v1";

export function importsLeftToday(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): number {
  return leftToday(IMPORT_KEY, DAILY_IMPORT_LIMIT, today, storage);
}

export function recordImport(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): void {
  recordUse(IMPORT_KEY, today, storage);
}

/** Picking recipes for a folder. Picks are saved per folder, so this only counts new or changed folders. */
export const DAILY_FOLDER_PICK_LIMIT = 20;
const FOLDER_PICK_KEY = "homely.folderPicks.count.v1";

export function folderPicksLeftToday(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): number {
  return leftToday(FOLDER_PICK_KEY, DAILY_FOLDER_PICK_LIMIT, today, storage);
}

export function recordFolderPick(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): void {
  recordUse(FOLDER_PICK_KEY, today, storage);
}

/** Planning a week with AI. Homely's own planner fills in once these run out. */
export const DAILY_MEAL_PLAN_LIMIT = 10;
const MEAL_PLAN_KEY = "homely.mealPlans.v1";

export function mealPlansLeftToday(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): number {
  return leftToday(MEAL_PLAN_KEY, DAILY_MEAL_PLAN_LIMIT, today, storage);
}

export function recordMealPlan(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): void {
  recordUse(MEAL_PLAN_KEY, today, storage);
}
