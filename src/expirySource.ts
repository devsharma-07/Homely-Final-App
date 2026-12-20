import type { FridgeItem } from "./types";

export const ESTIMATED_TAG = "Estimated";
export const SET_BY_YOU_TAG = "Set by you";

/** The short tag shown next to an item's expiry badge, or null for items saved before sources were tracked. */
export function expiryTag(item: Pick<FridgeItem, "expirySource">): string | null {
  if (!item.expirySource) return null;
  return item.expirySource === "manual" ? SET_BY_YOU_TAG : ESTIMATED_TAG;
}

function formatDay(isoTimestamp: string): string {
  return new Date(isoTimestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** A sentence saying where an item's expiry date came from. */
export function expiryExplanation(item: Pick<FridgeItem, "expirySource" | "expiryNote" | "addedAt">): string {
  const note = item.expiryNote ? ` ${item.expiryNote.replace(/\.?$/, ".")}` : "";
  switch (item.expirySource) {
    case "scan":
      return `Estimated by Homely from your scan on ${formatDay(item.addedAt)}, using typical shelf life.${note}`;
    case "grocery":
      return `Estimated when you finished shopping on ${formatDay(item.addedAt)}, using typical shelf life.${note}`;
    case "typed":
      return `Estimated by Homely from the name when you added it on ${formatDay(item.addedAt)}.${note}`;
    case "sample":
      return "An example date from the sample fridge.";
    case "manual":
      return "You set this date.";
    default:
      return "Added before Homely kept track of where dates come from.";
  }
}
