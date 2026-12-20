import { addDays } from "./expiry";
import { groceryKey } from "./grocery";
import { newId } from "./newId";
import { setLevel, stockKind } from "./stock";
import type { Category, ExpirySource, FridgeItem, PackageSize, ScannedItem, StockLevel } from "./types";

/** An item on the review screen, editable before it goes into the fridge. */
export interface DraftItem {
  key: string;
  name: string;
  category: Category;
  quantity: number;
  unit: string;
  expiry: string;
  /** "scan" (or "typed" when added by hand) until the user changes the date; then "manual". */
  expirySource: Extract<ExpirySource, "scan" | "manual" | "typed">;
  expiryNote?: string;
  /** For packages added by hand: the size of one, if given. */
  packageSize?: PackageSize;
  /** From a fridge scan: how full a package looks. */
  level?: Exclude<StockLevel, "empty">;
  /** From a fridge scan: the fridge item this is, so adding updates it instead of making a second one. */
  matchId?: string;
}

/** Shown under a fridge scan's date when Homely kept the date it already had. */
export const KEPT_DATE_NOTE = "Kept the date from when you added it";

/** A fridge scan's drafts: like a receipt's, but matched to what's already in the fridge. */
export function fridgeScanDrafts(scanned: ScannedItem[], existing: FridgeItem[], today: Date = new Date()): DraftItem[] {
  return scannedToDrafts(scanned, today, existing);
}

/**
 * Turns scanned items into editable drafts. With `existing` (a fridge scan), food already in the fridge is
 * matched to its item and keeps that item's date, which was estimated when it was fresh.
 */
export function scannedToDrafts(scanned: ScannedItem[], today: Date = new Date(), existing: FridgeItem[] = []): DraftItem[] {
  const used = new Set<string>();
  return scanned.map((item): DraftItem => {
    const match = existing.find((candidate) => !used.has(candidate.id) && groceryKey(candidate.name) === groceryKey(item.name));
    if (match) used.add(match.id);
    return {
      key: newId(),
      name: match?.name ?? item.name,
      category: match?.category ?? item.category,
      quantity: item.quantity,
      unit: item.unit,
      expiry: match ? match.expiry : addDays(today, item.shelfLifeDays),
      expirySource: "scan",
      expiryNote: match ? KEPT_DATE_NOTE : item.shelfLifeNote || undefined,
      // How full only means something for packages; eggs and apples go by their count.
      ...(item.level && stockKind(item) === "package" ? { level: item.level } : {}),
      ...(match ? { matchId: match.id } : {}),
    };
  });
}

/** A package's level from the scan; counted things (eggs, apples) go by their count instead. */
function withScannedLevel(item: FridgeItem, level: DraftItem["level"]): FridgeItem {
  if (!level || stockKind(item) === "count") return { ...item, level: undefined };
  return setLevel(item, level);
}

/**
 * Puts reviewed drafts into the fridge: matched ones update their item's amount (what the photo shows is
 * what's there now), the rest are added. Items not in the photos are left alone.
 */
export function applyScannedDrafts(items: FridgeItem[], drafts: DraftItem[], now: Date = new Date()): { items: FridgeItem[]; added: FridgeItem[]; updated: FridgeItem[] } {
  const updated: FridgeItem[] = [];
  const added: FridgeItem[] = [];
  let next = items;
  for (const draft of drafts) {
    const existing = draft.matchId ? next.find((item) => item.id === draft.matchId) : undefined;
    if (!existing) {
      const [item] = draftsToFridgeItems([draft], now);
      added.push(withScannedLevel(item, draft.level));
      continue;
    }
    const changed = withScannedLevel(
      {
        ...existing,
        name: draft.name.trim(),
        category: draft.category,
        quantity: draft.quantity,
        unit: draft.unit.trim() || "count",
        expiry: draft.expiry,
        // A date changed in the review is the person's; otherwise the item keeps where its date came from.
        ...(draft.expirySource === "manual" ? { expirySource: "manual" as const, expiryNote: undefined } : {}),
      },
      draft.level,
    );
    updated.push(changed);
    next = next.map((item) => (item.id === existing.id ? changed : item));
  }
  return { items: [...next, ...added], added, updated };
}

export function emptyDraft(today: Date = new Date()): DraftItem {
  return {
    key: newId(),
    name: "",
    category: "Other",
    quantity: 1,
    unit: "count",
    expiry: addDays(today, 7),
    expirySource: "manual",
  };
}

/** Changing a date by hand makes it the user's date rather than an estimate. */
export function setDraftExpiry(draft: DraftItem, expiry: string): DraftItem {
  return { ...draft, expiry, expirySource: "manual", expiryNote: undefined };
}

/** Returns what is wrong with a draft, or null if it can be saved. */
export function draftProblem(draft: DraftItem): string | null {
  if (draft.name.trim().length === 0) return "Add a name";
  if (!Number.isFinite(draft.quantity) || draft.quantity <= 0) return "Quantity must be more than 0";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.expiry)) return "Pick an expiry date";
  return null;
}

export function draftsToFridgeItems(drafts: DraftItem[], now: Date = new Date()): FridgeItem[] {
  return drafts.map((draft) => ({
    id: newId(),
    name: draft.name.trim(),
    category: draft.category,
    quantity: draft.quantity,
    unit: draft.unit.trim() || "count",
    expiry: draft.expiry,
    addedAt: now.toISOString(),
    expirySource: draft.expirySource,
    ...(draft.expiryNote ? { expiryNote: draft.expiryNote } : {}),
    ...(draft.packageSize && draft.packageSize.amount > 0 ? { packageSize: draft.packageSize } : {}),
  }));
}
