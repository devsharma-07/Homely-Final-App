// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  DAILY_ESTIMATE_LIMIT,
  DAILY_FOLDER_PICK_LIMIT,
  DAILY_GENERATION_LIMIT,
  DAILY_IMPORT_LIMIT,
  DAILY_MEAL_PLAN_LIMIT,
  DAILY_SCAN_LIMIT,
} from "../src/scanLimit";
import { createTestDatabase, DEV, FRIEND, runAs } from "./testDatabase";

let db: PGlite;
beforeAll(async () => {
  db = await createTestDatabase();
}, 60_000);
beforeEach(() => db.exec("delete from public.ai_usage"));
afterAll(() => db.close());

const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

async function start(userId: string | null, feature = "scan", on = day()) {
  return (await runAs<{ answer: string }>(db, userId, `select public.start_ai_use('${feature}', '${on}') as answer`)).rows[0].answer;
}
const finish = (userId: string, feature = "scan", on = day()) => runAs(db, userId, `select public.finish_ai_use('${feature}', '${on}')`);
const seenBy = async (userId: string) => (await runAs(db, userId, "select feature, used from public.ai_usage")).rows;

describe("daily AI limits in the database", () => {
  it("stops each feature at the number the app shows, without touching other people's", async () => {
    const shown = {
      scan: DAILY_SCAN_LIMIT,
      recipes: DAILY_GENERATION_LIMIT,
      nutrition: DAILY_ESTIMATE_LIMIT,
      import: DAILY_IMPORT_LIMIT,
      "folder-picks": DAILY_FOLDER_PICK_LIMIT,
      "meal-plan": DAILY_MEAL_PLAN_LIMIT,
    };
    for (const [feature, limit] of Object.entries(shown)) {
      for (let i = 0; i < limit; i++) {
        expect(await start(DEV, feature)).toBe("ok");
        await finish(DEV, feature);
      }
      expect(await start(DEV, feature)).toBe("limit");
    }
    expect(await seenBy(DEV)).toHaveLength(6);
    expect(await seenBy(FRIEND)).toEqual([]);
    expect(await start(FRIEND)).toBe("ok");
  }, 30_000);

  it("doesn't charge for failed scans, but stops endless ones", async () => {
    for (let i = 0; i < DAILY_SCAN_LIMIT * 3; i++) expect(await start(DEV)).toBe("ok");
    expect(await seenBy(DEV)).toEqual([{ feature: "scan", used: 0 }]);
    expect(await start(DEV)).toBe("tries");
  });

  it("gives a fresh count each day, but only for days that could be today somewhere", async () => {
    expect(await start(DEV, "scan", day(1))).toBe("ok");
    expect(await start(DEV, "scan", day(-1))).toBe("ok");
    await expect(start(DEV, "scan", day(2))).rejects.toThrow(/not today/);
    await expect(start(DEV, "scan", day(-30))).rejects.toThrow(/not today/);
    await expect(start(DEV, "made-up")).rejects.toThrow(/Unknown AI feature/);
  });

  it("doesn't let anyone reset their count, or a visitor use the AI", async () => {
    await start(DEV);
    await finish(DEV);
    await expect(runAs(db, DEV, "update public.ai_usage set used = 0")).rejects.toThrow(/permission denied/);
    await expect(runAs(db, DEV, "delete from public.ai_usage")).rejects.toThrow(/permission denied/);
    await expect(runAs(db, DEV, `insert into public.ai_usage values ('${DEV}', '${day(1)}', 'scan', 0, 0)`)).rejects.toThrow(/permission denied/);
    await expect(start(null)).rejects.toThrow(/permission denied/);
    await expect(runAs(db, null, "select * from public.ai_usage")).rejects.toThrow(/permission denied/);
    expect(await seenBy(DEV)).toEqual([{ feature: "scan", used: 1 }]);
  });
});
