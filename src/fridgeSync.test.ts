import { describe, expect, it } from "vitest";
import { applyRemoteChanges, fromRow, mergeFridge, toBase, toRow } from "./fridgeSync";
import { isSecretKey } from "./supabase";
import type { FridgeItem } from "./types";

function food(id: string, quantity = 1): FridgeItem {
  return { id, name: id, category: "Other", quantity, unit: "count", expiry: "2026-12-30", addedAt: "2026-12-22T10:00:00.000Z" };
}

/** What both sides end up with after one sync. */
function synced(local: FridgeItem[], before: FridgeItem[], remote: FridgeItem[]) {
  const { changes, toSave, toDelete } = mergeFridge(local, toBase(before), remote);
  const here = applyRemoteChanges(local, changes);
  const there = [...remote.filter((item) => !toDelete.includes(item.id) && !toSave.some((saved) => saved.id === item.id)), ...toSave];
  const view = (items: FridgeItem[]) => items.map((item) => `${item.id}:${item.quantity}`).sort();
  expect(view(here)).toEqual(view(there));
  return view(here);
}

describe("merging the fridge between devices", () => {
  const milk = food("milk");
  const eggs = food("eggs", 6);

  it("does nothing when nothing changed", () => {
    expect(mergeFridge([milk], toBase([milk]), [milk])).toEqual({ changes: { upserted: [], removedIds: [] }, toSave: [], toDelete: [] });
  });

  it("combines food added on both devices", () => {
    expect(synced([milk], [], [eggs])).toEqual(["eggs:6", "milk:1"]);
  });

  it("carries a deletion both ways instead of bringing the food back", () => {
    expect(synced([eggs], [milk, eggs], [milk, eggs])).toEqual(["eggs:6"]);
    expect(synced([milk, eggs], [milk, eggs], [eggs])).toEqual(["eggs:6"]);
  });

  it("carries an edit both ways", () => {
    expect(synced([food("milk", 3)], [milk], [milk])).toEqual(["milk:3"]);
    expect(synced([milk], [milk], [food("milk", 3)])).toEqual(["milk:3"]);
  });

  it("lets the last device to sync win when both changed one item", () => {
    expect(synced([food("milk", 2)], [milk], [food("milk", 5)])).toEqual(["milk:2"]);
    // An edit beats a deletion, so food someone just updated isn't lost.
    expect(synced([food("milk", 2)], [milk], [])).toEqual(["milk:2"]);
  });

  it("uploads a fridge from before accounts were online, and never empties it", () => {
    expect(synced([milk, eggs], [], [])).toEqual(["eggs:6", "milk:1"]);
  });
});

describe("database rows", () => {
  it("keeps every detail of an item, including the server's way of writing times", () => {
    const flour: FridgeItem = {
      ...food("flour"),
      expirySource: "typed",
      expiryNote: "Flour: about 8 months in the pantry",
      packageSize: { amount: 2, unit: "kg" },
      amountLeft: 1700,
      level: "half",
    };
    expect(fromRow({ ...toRow(flour), added_at: "2026-12-22T10:00:00+00:00" })).toEqual(flour);
    expect(fromRow(toRow(food("milk")))).toEqual(food("milk"));
  });
});

describe("the Supabase key", () => {
  it("spots secret keys, which must never be in the browser", () => {
    const jwt = (role: string) => `x.${btoa(JSON.stringify({ role }))}.y`;
    expect(isSecretKey("sb_secret_abc")).toBe(true);
    expect(isSecretKey(jwt("service_role"))).toBe(true);
    expect(isSecretKey("sb_publishable_abc")).toBe(false);
    expect(isSecretKey(jwt("anon"))).toBe(false);
  });
});
