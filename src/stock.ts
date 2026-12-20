// How much of each fridge item is left. Homely tracks food two ways:
// counted things (bananas, eggs) by the piece, and packages (flour, pepper, milk) by a level,
// or by an amount when the person enters the package's size.
import { formatInUnit, parseAmount, toBase, unitInfo, type BaseUnit } from "./amounts";
import { findFoodGuide } from "./foodGuide";
import type { FridgeItem, PackageSize, StockLevel } from "./types";

export type StockKind = "count" | "package";

export const STOCK_LEVELS: StockLevel[] = ["full", "half", "low", "empty"];
export const LEVEL_LABELS: Record<StockLevel, string> = { full: "Full", half: "Half", low: "Low", empty: "Empty" };
const LEVEL_FRACTION: Record<StockLevel, number> = { full: 1, half: 0.5, low: 0.2, empty: 0 };

const COUNT_UNITS = new Set(["count", "dozen", "piece", "pieces", "pc", "pcs", "each", "whole", "item", "items", ""]);

type Named = Pick<FridgeItem, "name" | "unit">;

/** Counted by the piece (bananas, eggs) or kept as a package (flour, pepper, milk). Known foods go by Homely's food guide. */
export function stockKind(item: Named): StockKind {
  const unit = item.unit.trim().toLowerCase();
  if (unit === "dozen") return "count";
  const guide = findFoodGuide(item.name);
  if (guide) return guide.unit === "count" || guide.unit === "dozen" ? "count" : "package";
  return COUNT_UNITS.has(unit) ? "count" : "package";
}

/** Grams per millilitre, so a recipe's cups can come out of a bag measured in grams. */
function densityOf(item: Pick<FridgeItem, "name" | "category">): number {
  const guide = findFoodGuide(item.name);
  if (guide?.density) return guide.density;
  return item.category === "Dairy" || item.category === "Drinks" || item.category === "Condiments" ? 1 : 0.6;
}

/** Pieces of a counted item: a dozen eggs is 12. */
export function piecesOf(item: Pick<FridgeItem, "quantity" | "unit">): number {
  return item.unit.trim().toLowerCase() === "dozen" ? item.quantity * 12 : item.quantity;
}

function sizeInfo(size: PackageSize): { base: BaseUnit; perPackage: number } | null {
  const info = unitInfo(size.unit);
  return info ? { base: info.base, perPackage: size.amount * info.factor } : null;
}

/** How much is left in base units (g, ml, or pieces), for packages whose size is known. */
export function amountLeft(item: FridgeItem): number | null {
  if (!item.packageSize) return null;
  const info = sizeInfo(item.packageSize);
  if (!info) return null;
  return item.amountLeft ?? info.perPackage * Math.max(item.quantity, 0);
}

/** Full, Half, Low, or Empty for a package; null for counted items. */
export function levelOf(item: FridgeItem): StockLevel | null {
  if (stockKind(item) === "count") return null;
  const left = amountLeft(item);
  if (left !== null && item.packageSize) {
    const total = (sizeInfo(item.packageSize)?.perPackage ?? 0) * Math.max(item.quantity, 1);
    const fraction = total > 0 ? left / total : 0;
    if (fraction <= 0) return "empty";
    if (fraction >= 0.67) return "full";
    return fraction >= 0.34 ? "half" : "low";
  }
  if (item.quantity <= 0) return "empty";
  return item.level ?? "full";
}

/** True when there's some of it left to cook with. */
export function hasSome(item: FridgeItem): boolean {
  return stockKind(item) === "count" ? item.quantity > 0 : levelOf(item) !== "empty";
}

/** "About 1.6 kg left", for packages whose size is known. */
export function amountLeftText(item: FridgeItem): string | null {
  const left = amountLeft(item);
  if (left === null || !item.packageSize) return null;
  return `About ${formatInUnit(left, item.packageSize.unit)} left`;
}

/** Sets a package's level. With a known size, the amount left follows (Half of a 2 kg bag is 1 kg). */
export function setLevel(item: FridgeItem, level: StockLevel): FridgeItem {
  const quantity = level !== "empty" && item.quantity <= 0 ? 1 : item.quantity;
  const info = item.packageSize ? sizeInfo(item.packageSize) : null;
  if (info) return { ...item, quantity, amountLeft: Math.round(LEVEL_FRACTION[level] * info.perPackage * Math.max(quantity, 1) * 10) / 10, level: undefined };
  return { ...item, quantity, level };
}

/** Saves a package's size, or removes it. A new size starts the package full unless an amount left is given. */
export function setPackageSize(item: FridgeItem, size: PackageSize | null, left?: number): FridgeItem {
  if (!size) return { ...item, packageSize: undefined, amountLeft: undefined, level: levelOf(item) ?? undefined };
  const info = sizeInfo(size);
  if (!info || !(size.amount > 0)) return item;
  const full = info.perPackage * Math.max(item.quantity, 1);
  const amount = left !== undefined && Number.isFinite(left) ? Math.min(Math.max(left, 0), full) : full;
  return { ...item, quantity: Math.max(item.quantity, 1), packageSize: size, amountLeft: amount, level: undefined };
}

/** One more or one fewer: a counted piece, or a whole package (a new package arrives full). */
export function adjustStock(item: FridgeItem, delta: number): FridgeItem {
  const quantity = Math.max(0, Math.round((item.quantity + delta) * 10) / 10);
  if (stockKind(item) === "count") return { ...item, quantity };
  const info = item.packageSize ? sizeInfo(item.packageSize) : null;
  if (info) {
    const left = amountLeft(item) ?? 0;
    const amount = delta > 0 ? left + info.perPackage * delta : Math.min(left, info.perPackage * quantity);
    return { ...item, quantity, amountLeft: Math.round(Math.max(amount, 0) * 10) / 10 };
  }
  return { ...item, quantity, level: delta > 0 && levelOf(item) === "empty" ? "full" : item.level };
}

/**
 * How much of this item a recipe amount needs, in the item's own terms (pieces, or the package's g/ml/pieces).
 * Null when Homely can't tell, like "1 handful" from a bag with no size.
 */
export function amountNeeded(item: FridgeItem, ingredient: string, recipeAmount: string | undefined): number | null {
  const parsed = recipeAmount ? parseAmount(recipeAmount) : null;
  if (!parsed) return null;
  if (stockKind(item) === "count") {
    // A garlic bulb has about 10 cloves.
    if (parsed.unit === "clove") return /garlic/i.test(ingredient) || /garlic/i.test(item.name) ? parsed.value / 10 : parsed.value;
    return parsed.unit === null || unitInfo(parsed.unit)?.base === "piece" ? parsed.value : null;
  }
  if (!item.packageSize) return null;
  const info = sizeInfo(item.packageSize);
  return info ? toBase(parsed, info.base, densityOf(item)) : null;
}

/** "2", "1.6 kg": what an amount in the item's terms looks like. */
export function formatStockAmount(item: FridgeItem, value: number): string {
  if (stockKind(item) === "count") return String(Math.round(value * 10) / 10);
  return item.packageSize ? formatInUnit(value, item.packageSize.unit) : String(value);
}

/** How much the item has, in the same terms as amountNeeded. Null for packages with no size. */
export function amountHave(item: FridgeItem): number | null {
  return stockKind(item) === "count" ? piecesOf(item) : amountLeft(item);
}

/**
 * Takes what a recipe used out of one item. Counted items lose the pieces the recipe names (1 if it doesn't say).
 * Packages with a size lose the measured amount; packages without one are left as they are (Dev's choice).
 */
export function takeFromItem(item: FridgeItem, ingredient: string, recipeAmount: string | undefined): { item: FridgeItem; changed: boolean } {
  const needed = amountNeeded(item, ingredient, recipeAmount);
  if (stockKind(item) === "count") {
    const pieces = Math.max(0, Math.round((piecesOf(item) - (needed ?? 1)) * 10) / 10);
    // A dozen eggs with 3 used becomes 9 eggs.
    const unit = item.unit.trim().toLowerCase() === "dozen" ? "count" : item.unit;
    return { item: { ...item, quantity: pieces, unit }, changed: true };
  }
  const left = amountLeft(item);
  const info = item.packageSize ? sizeInfo(item.packageSize) : null;
  if (left === null || needed === null || !info) return { item, changed: false };
  const remaining = Math.round(Math.max(0, left - needed) * 10) / 10;
  // The count of packages follows what's left: two bags with one used up is one bag.
  const quantity = remaining > 0 ? Math.max(1, Math.ceil(remaining / info.perPackage - 1e-9)) : 0;
  return { item: { ...item, quantity, amountLeft: remaining }, changed: true };
}
