/**
 * Keeps the fridge on this device and the one in the database the same.
 *
 * Homely remembers the fridge as the server last had it (the "base"). Comparing this device with the base shows
 * what changed here; comparing the server with the base shows what changed elsewhere. So changes made offline
 * survive, and a deleted item isn't mistaken for one the other device just added.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Category, ExpirySource, FridgeItem, StockLevel } from "./types";

const TABLE = "fridge_items";
const PAGE_SIZE = 500;
/** Deleted IDs go in the web address, which can only be so long. */
const DELETE_BATCH = 100;

/** A row of public.fridge_items, without the owner. */
export interface FridgeRow {
  id: string;
  name: string;
  category: Category;
  quantity: number;
  unit: string;
  expiry: string;
  added_at: string;
  expiry_source: ExpirySource | null;
  expiry_note: string | null;
  package_amount: number | null;
  package_unit: string | null;
  amount_left: number | null;
  level: StockLevel | null;
}

const COLUMNS = "id,name,category,quantity,unit,expiry,added_at,expiry_source,expiry_note,package_amount,package_unit,amount_left,level";

function isoTime(value: string): string {
  const time = Date.parse(value);
  return new Date(Number.isFinite(time) ? time : 0).toISOString();
}

/** Lengths match the limits in the database, so one long name can't block the whole fridge from saving. */
export function toRow(item: FridgeItem): FridgeRow {
  return {
    id: item.id,
    name: item.name.slice(0, 200) || "Item",
    category: item.category,
    quantity: Math.max(0, item.quantity),
    unit: item.unit.slice(0, 60),
    expiry: item.expiry,
    added_at: isoTime(item.addedAt),
    expiry_source: item.expirySource ?? null,
    expiry_note: item.expiryNote?.slice(0, 500) ?? null,
    package_amount: item.packageSize?.amount ?? null,
    package_unit: item.packageSize?.unit.slice(0, 60) ?? null,
    amount_left: item.amountLeft ?? null,
    level: item.level ?? null,
  };
}

export function fromRow(row: FridgeRow): FridgeItem {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    quantity: row.quantity,
    unit: row.unit,
    expiry: row.expiry,
    addedAt: isoTime(row.added_at),
    ...(row.expiry_source ? { expirySource: row.expiry_source } : {}),
    ...(row.expiry_note ? { expiryNote: row.expiry_note } : {}),
    ...(row.package_amount !== null && row.package_unit !== null ? { packageSize: { amount: row.package_amount, unit: row.package_unit } } : {}),
    ...(row.amount_left !== null ? { amountLeft: row.amount_left } : {}),
    ...(row.level ? { level: row.level } : {}),
  };
}

/** Each item as the server last had it, by ID, written out so two versions can be compared. */
export type SyncBase = Record<string, string>;

export function fingerprint(item: FridgeItem): string {
  return JSON.stringify(toRow(item));
}

export function toBase(items: FridgeItem[]): SyncBase {
  return Object.fromEntries(items.map((item) => [item.id, fingerprint(item)]));
}

/** What other devices changed, to apply here. */
export interface RemoteChanges {
  upserted: FridgeItem[];
  removedIds: string[];
}

export interface MergeResult {
  changes: RemoteChanges;
  /** What this device changed, to send to the server. */
  toSave: FridgeItem[];
  toDelete: string[];
}

/** Compares this device, the server, and the base. When both sides changed one item, this device's change wins, as the latest to arrive. */
export function mergeFridge(local: FridgeItem[], base: SyncBase, remote: FridgeItem[]): MergeResult {
  const remoteById = new Map(remote.map((item) => [item.id, item]));
  const localIds = new Set(local.map((item) => item.id));
  const result: MergeResult = { changes: { upserted: [], removedIds: [] }, toSave: [], toDelete: [] };

  for (const item of local) {
    const mine = fingerprint(item);
    const theirs = remoteById.get(item.id);
    if (theirs && fingerprint(theirs) === mine) continue;
    const known = base[item.id];
    const changedHere = known === undefined ? !theirs : known !== mine;
    if (changedHere) result.toSave.push(item);
    else if (theirs) result.changes.upserted.push(theirs);
    else result.changes.removedIds.push(item.id);
  }
  for (const item of remote) {
    if (localIds.has(item.id)) continue;
    if (base[item.id] === undefined) result.changes.upserted.push(item);
    else result.toDelete.push(item.id);
  }
  return result;
}

export function hasChanges(changes: RemoteChanges): boolean {
  return changes.upserted.length > 0 || changes.removedIds.length > 0;
}

export function applyRemoteChanges(items: FridgeItem[], { upserted, removedIds }: RemoteChanges): FridgeItem[] {
  const removed = new Set(removedIds);
  const updates = new Map(upserted.map((item) => [item.id, item]));
  const present = new Set(items.map((item) => item.id));
  return [
    ...items.filter((item) => !removed.has(item.id)).map((item) => updates.get(item.id) ?? item),
    ...upserted.filter((item) => !present.has(item.id)),
  ];
}

// ---------- Talking to the database ----------

/** Everything in this person's fridge. Throws unless the whole list arrived: a missing item would look deleted. */
export async function pullFridge(client: SupabaseClient, userId: string): Promise<FridgeItem[]> {
  const rows: FridgeRow[] = [];
  for (;;) {
    const { data, error, count } = await client
      .from(TABLE)
      .select(COLUMNS, { count: "exact" })
      .eq("user_id", userId)
      .order("id")
      .range(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw error;
    if (count === null) throw new Error("The server didn't say how many items there are.");
    rows.push(...(data as FridgeRow[]));
    if (rows.length >= count) return rows.map(fromRow).sort((a, b) => a.addedAt.localeCompare(b.addedAt));
    if (data.length === 0) throw new Error("The server sent only part of the fridge.");
  }
}

export async function saveToCloud(client: SupabaseClient, userId: string, items: FridgeItem[]): Promise<void> {
  if (items.length === 0) return;
  const rows = items.map((item) => ({ user_id: userId, ...toRow(item) }));
  const { error } = await client.from(TABLE).upsert(rows, { onConflict: "user_id,id" });
  if (error) throw error;
}

export async function deleteFromCloud(client: SupabaseClient, userId: string, ids: string[]): Promise<void> {
  for (let start = 0; start < ids.length; start += DELETE_BATCH) {
    const { error } = await client.from(TABLE).delete().eq("user_id", userId).in("id", ids.slice(start, start + DELETE_BATCH));
    if (error) throw error;
  }
}
