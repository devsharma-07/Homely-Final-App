import { FOOD_GUIDES, type FoodGuide } from "./data/foods";
import { hasWordStarting } from "./search";
import type { Category } from "./types";

/** Typical days a food lasts when Homely only knows its category. */
export const SHELF_LIFE_BY_CATEGORY: Record<Category, number> = {
  Produce: 5,
  Dairy: 10,
  Protein: 3,
  Grains: 180,
  Condiments: 180,
  Frozen: 90,
  Drinks: 14,
  Other: 30,
};

/** Homely's best guess about a food from its name. */
export interface FoodEstimate {
  category: Category;
  days: number;
  unit: string;
  /** Why, like "Flour: about 6 months in the pantry." */
  note: string;
  /** False when Homely didn't recognize the name and fell back to a default. */
  known: boolean;
}

/** The common food this name is, by its longest matching word: "black pepper" beats "pepper", "coconut milk" beats "milk". */
export function findFoodGuide(name: string): FoodGuide | null {
  const lower = name.trim().toLowerCase();
  if (!lower) return null;
  let best: { guide: FoodGuide; length: number } | null = null;
  for (const guide of FOOD_GUIDES) {
    for (const word of guide.names) {
      if (word.length > (best?.length ?? 0) && hasWordStarting(lower, word)) best = { guide, length: word.length };
    }
  }
  return best?.guide ?? null;
}

/** "6 months", "2 years", "10 days". */
export function spanText(days: number): string {
  if (days >= 365) {
    const years = Math.round(days / 365);
    return `${years} year${years === 1 ? "" : "s"}`;
  }
  if (days >= 60) return `${Math.round(days / 30)} months`;
  if (days >= 14 && days % 7 === 0) return `${days / 7} weeks`;
  return `${days} day${days === 1 ? "" : "s"}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Category, typical shelf life, and usual unit for a food name. Uses the food guide when the name is recognized,
 * otherwise the category's typical shelf life (the given category, or "Other").
 */
export function estimateFood(name: string, fallbackCategory: Category = "Other"): FoodEstimate {
  const guide = findFoodGuide(name);
  const label = capitalize(name.trim().toLowerCase()) || "This";
  if (guide) {
    return {
      category: guide.category,
      days: guide.days,
      unit: guide.unit,
      note: `${label}: about ${spanText(guide.days)} ${guide.storage}.`,
      known: true,
    };
  }
  const days = SHELF_LIFE_BY_CATEGORY[fallbackCategory];
  return {
    category: fallbackCategory,
    days,
    unit: "count",
    note: `${label}: about ${spanText(days)}, typical for ${fallbackCategory === "Other" ? "most foods" : fallbackCategory.toLowerCase()}.`,
    known: false,
  };
}
