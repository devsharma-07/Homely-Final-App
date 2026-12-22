import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "./homelyStore";
import { cleanSettings, mergeSettings } from "./settingsSync";
import type { Settings } from "./types";

const having = (changes: Partial<Settings>): Settings => ({ ...DEFAULT_SETTINGS, ...changes });
const base = having({});

describe("merging preferences between devices", () => {
  it("does nothing when nothing changed, or before the welcome questions", () => {
    expect(mergeSettings(base, base, base)).toEqual({ toApply: {}, toSave: {} });
    expect(mergeSettings(null, null, null)).toEqual({ toApply: {}, toSave: {} });
  });

  it("uploads everything the first time, and downloads everything on a new device", () => {
    const vegan = having({ diet: "Vegan" });
    expect(mergeSettings(vegan, null, null)).toEqual({ toApply: {}, toSave: vegan });
    expect(mergeSettings(null, null, vegan)).toEqual({ toApply: vegan, toSave: {} });
  });

  it("keeps different settings changed on two devices", () => {
    expect(mergeSettings(having({ diet: "Keto" }), base, having({ calorieGoal: 1800 }))).toEqual({ toApply: { calorieGoal: 1800 }, toSave: { diet: "Keto" } });
  });

  it("lets the last device to sync win when both changed one setting", () => {
    expect(mergeSettings(having({ diet: "Keto" }), base, having({ diet: "Paleo" }))).toEqual({ toApply: {}, toSave: { diet: "Keto" } });
  });

  it("uses the account's preferences on a device from before syncing, but never drops an allergy", () => {
    const merged = mergeSettings(having({ diet: "Keto", allergies: ["nuts"] }), null, having({ diet: "Vegan", allergies: ["soy"] }));
    expect(merged.toApply).toMatchObject({ diet: "Vegan", allergies: ["nuts", "soy"] });
    expect(merged.toSave).toEqual({ allergies: ["nuts", "soy"] });
  });

  it("trims older saves to what the database accepts", () => {
    const many = Array.from({ length: 30 }, (_, index) => `food ${index}`);
    expect(cleanSettings(having({ favoriteFoods: many })).favoriteFoods).toHaveLength(20);
  });
});
