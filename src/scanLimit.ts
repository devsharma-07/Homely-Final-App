import type { SupabaseClient } from "@supabase/supabase-js";
import type { AiFeature } from "../api/_usage";
import { toDateString } from "./expiry";

/**
 * Daily limits on the features that use the free Gemini quota.
 *
 * With an online account, the database keeps the count and the server enforces it (api/_usage.ts); this file
 * only shows it. Without one, the count stays in the browser, which keeps honest users within the quota but
 * can't stop someone determined to get around it.
 */

interface UsageAccount {
  client: SupabaseClient;
  userId: string;
}

interface AccountUsage {
  day: string;
  used: Partial<Record<AiFeature, number>>;
}

let account: UsageAccount | null = null;
let accountUsage: AccountUsage | null = null;
// Each download gets a number, so a slow one can't replace something newer.
let latestRefresh = 0;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function subscribeToUsage(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Switches to an online account's counts, or back to this browser's with null. */
export function setUsageAccount(next: UsageAccount | null): void {
  account = next;
  accountUsage = null;
  latestRefresh += 1;
  notify();
}

/** Downloads the account's counts for today, including uses on other devices. Keeps the last known ones if it can't. */
export async function refreshAiUsage(): Promise<void> {
  if (!account) return;
  const refresh = ++latestRefresh;
  const day = toDateString(new Date());
  const { data, error } = await account.client.from("ai_usage").select("feature, used").eq("day", day);
  if (error || refresh !== latestRefresh) return;
  accountUsage = { day, used: Object.fromEntries(data.map((row) => [row.feature, row.used])) };
  notify();
}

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

function leftToday(feature: AiFeature, key: string, limit: number, today: Date, storage: Storage | undefined): number {
  if (account) {
    // Until the count arrives, assume there are uses left: the server has the final say.
    const used = accountUsage?.day === toDateString(today) ? (accountUsage.used[feature] ?? 0) : 0;
    return Math.max(0, limit - used);
  }
  const saved = readCount(key, storage);
  const used = saved?.date === toDateString(today) ? saved.count : 0;
  return Math.max(0, limit - used);
}

function recordUse(feature: AiFeature, key: string, today: Date, storage: Storage | undefined): void {
  const date = toDateString(today);
  if (account) {
    // The server has already counted it. Show that right away, then check for uses on other devices.
    const used = accountUsage?.day === date ? accountUsage.used : {};
    accountUsage = { day: date, used: { ...used, [feature]: (used[feature] ?? 0) + 1 } };
    notify();
    void refreshAiUsage();
    return;
  }
  const saved = readCount(key, storage);
  const count = (saved?.date === date ? saved.count : 0) + 1;
  try {
    storage?.setItem(key, JSON.stringify({ date, count }));
  } catch {
    // If the browser won't save, the limit simply can't be tracked.
  }
  notify();
}

export const DAILY_SCAN_LIMIT = 10;
// Named before the app was renamed Homely; changing it would reset everyone's scan count.
const SCAN_KEY = "larder.scans.v1";

export function scansLeftToday(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): number {
  return leftToday("scan", SCAN_KEY, DAILY_SCAN_LIMIT, today, storage);
}

export function recordScan(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): void {
  recordUse("scan", SCAN_KEY, today, storage);
}

/** Each generation creates up to 4 recipes. */
export const DAILY_GENERATION_LIMIT = 10;
const GENERATION_KEY = "homely.generations.v1";

export function generationsLeftToday(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): number {
  return leftToday("recipes", GENERATION_KEY, DAILY_GENERATION_LIMIT, today, storage);
}

export function recordGeneration(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): void {
  recordUse("recipes", GENERATION_KEY, today, storage);
}

/** Calorie estimates for online recipes are small requests, so they get a more generous limit of their own. */
export const DAILY_ESTIMATE_LIMIT = 30;
const ESTIMATE_KEY = "homely.estimates.v1";

export function estimatesLeftToday(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): number {
  return leftToday("nutrition", ESTIMATE_KEY, DAILY_ESTIMATE_LIMIT, today, storage);
}

export function recordEstimate(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): void {
  recordUse("nutrition", ESTIMATE_KEY, today, storage);
}

/** Importing a recipe from a screenshot, website, or video. */
export const DAILY_IMPORT_LIMIT = 10;
const IMPORT_KEY = "homely.imports.v1";

export function importsLeftToday(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): number {
  return leftToday("import", IMPORT_KEY, DAILY_IMPORT_LIMIT, today, storage);
}

export function recordImport(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): void {
  recordUse("import", IMPORT_KEY, today, storage);
}

/** Picking recipes for a folder. Picks are saved per folder, so this only counts new or changed folders. */
export const DAILY_FOLDER_PICK_LIMIT = 20;
const FOLDER_PICK_KEY = "homely.folderPicks.count.v1";

export function folderPicksLeftToday(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): number {
  return leftToday("folder-picks", FOLDER_PICK_KEY, DAILY_FOLDER_PICK_LIMIT, today, storage);
}

export function recordFolderPick(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): void {
  recordUse("folder-picks", FOLDER_PICK_KEY, today, storage);
}

/** Planning a week with AI. Homely's own planner fills in once these run out. */
export const DAILY_MEAL_PLAN_LIMIT = 10;
const MEAL_PLAN_KEY = "homely.mealPlans.v1";

export function mealPlansLeftToday(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): number {
  return leftToday("meal-plan", MEAL_PLAN_KEY, DAILY_MEAL_PLAN_LIMIT, today, storage);
}

export function recordMealPlan(today: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): void {
  recordUse("meal-plan", MEAL_PLAN_KEY, today, storage);
}
