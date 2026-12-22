/**
 * Keeps preferences the same on every device, one setting at a time, so changing the diet on the phone doesn't
 * undo a new calorie goal from the laptop. Like the fridge (fridgeSync.ts), it compares both sides with the
 * "base": the preferences as the server last had them.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { ALLERGIES } from "./data/catalog";
import { readSettings, type HomelyState } from "./homelyStore";
import type { Settings } from "./types";

const TABLE = "preferences";
const COLUMNS = { diet: "diet", goals: "goals", calorieGoal: "calorie_goal", allergies: "allergies", cuisines: "cuisines", favoriteFoods: "favorite_foods" } as const;
const SETTING_NAMES = Object.keys(COLUMNS) as (keyof Settings)[];
/** PostgREST's code for a table that doesn't exist. */
const MISSING_TABLE = "PGRST205";

function pick(settings: Settings, names: (keyof Settings)[]): Partial<Settings> {
  return Object.fromEntries(names.map((name) => [name, settings[name]]));
}

/** The settings where `a` and `b` differ. */
export function differences(a: Settings, b: Settings): (keyof Settings)[] {
  return SETTING_NAMES.filter((name) => JSON.stringify(a[name]) !== JSON.stringify(b[name]));
}

/** Preferences the database will take. Its limits match what the app allows; this covers older saves. */
export function cleanSettings(settings: Settings): Settings {
  return readSettings({ ...settings, favoriteFoods: settings.favoriteFoods.map((food) => food.slice(0, 40)).slice(0, 20) });
}

export interface SettingsMerge {
  /** Changed on another device, to apply here. */
  toApply: Partial<Settings>;
  /** Changed here, to send to the server. */
  toSave: Partial<Settings>;
}

/**
 * Compares this device, the server, and the base. A setting changed on both sides keeps this device's version, as
 * the latest to arrive. `local` is null before the welcome questions; `remote` is null before anything was saved.
 */
export function mergeSettings(local: Settings | null, base: Settings | null, remote: Settings | null): SettingsMerge {
  if (!remote) return { toApply: {}, toSave: local ? pick(local, SETTING_NAMES) : {} };
  if (!local) return { toApply: pick(remote, SETTING_NAMES), toSave: {} };
  if (!base) {
    // Both were set up before preferences synced. The account's win, but no allergy is ever dropped along the way.
    const allergies = ALLERGIES.filter((allergy) => remote.allergies.includes(allergy) || local.allergies.includes(allergy));
    if (allergies.length === remote.allergies.length) return { toApply: pick(remote, SETTING_NAMES), toSave: {} };
    return { toApply: { ...pick(remote, SETTING_NAMES), allergies }, toSave: { allergies } };
  }
  const changedHere = differences(local, base);
  const different = differences(local, remote);
  return {
    toApply: pick(remote, different.filter((name) => !changedHere.includes(name))),
    toSave: pick(local, different.filter((name) => changedHere.includes(name))),
  };
}

/** Having preferences on the account means the welcome questions were answered somewhere. */
export function applySettings(state: HomelyState, changes: Partial<Settings>): HomelyState {
  return { ...state, settings: { ...state.settings, ...changes }, onboarded: true };
}

function toColumns(settings: Partial<Settings>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(settings).map(([name, value]) => [COLUMNS[name as keyof Settings], value]));
}

/** The account's preferences, null if it has none yet, or "unavailable" if the table hasn't been created. */
export async function pullSettings(client: SupabaseClient, userId: string): Promise<Settings | null | "unavailable"> {
  const { data, error } = await client.from(TABLE).select(Object.values(COLUMNS).join(",")).eq("user_id", userId);
  if (error?.code === MISSING_TABLE) {
    console.warn("Preferences aren't syncing: run the SQL in supabase/migrations/.");
    return "unavailable";
  }
  if (error) throw error;
  const row = (data as unknown as Record<string, unknown>[])[0];
  return row ? readSettings(Object.fromEntries(SETTING_NAMES.map((name) => [name, row[COLUMNS[name]]]))) : null;
}

/** Saves only the settings that changed, so a change made elsewhere at the same moment isn't overwritten. */
export async function saveSettingsToCloud(client: SupabaseClient, userId: string, changes: Partial<Settings>, isNew: boolean): Promise<void> {
  if (Object.keys(changes).length === 0) return;
  const { error } = isNew
    ? // If another device got there first, theirs stay, and the next sync brings them here.
      await client.from(TABLE).upsert({ user_id: userId, ...toColumns(changes) }, { onConflict: "user_id", ignoreDuplicates: true })
    : await client.from(TABLE).update(toColumns(changes)).eq("user_id", userId);
  if (error) throw error;
}
