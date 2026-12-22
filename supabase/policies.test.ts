// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, DEV, FRIEND, runAs } from "./testDatabase";

// Runs the real migration in a real Postgres (inside this process), so the access rules themselves are tested.
const MILK = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
}, 60_000);
afterAll(() => db.close());

const as = (userId: string | null, statement: string) => runAs<{ name: string }>(db, userId, statement);

const insertMilk = (owner: string) =>
  `insert into public.fridge_items (user_id, id, name, category, quantity, unit, expiry, added_at)
   values ('${owner}', '${MILK}', 'Milk', 'Dairy', 1, 'count', '2026-12-30', now())`;

describe("fridge_items access rules", () => {
  it("lets people reach only their own fridge", async () => {
    await as(DEV, insertMilk(DEV));
    expect((await as(DEV, "select name from public.fridge_items")).rows).toEqual([{ name: "Milk" }]);

    expect((await as(FRIEND, "select name from public.fridge_items")).rows).toEqual([]);
    expect((await as(FRIEND, "update public.fridge_items set name = 'Hacked'")).affectedRows).toBe(0);
    expect((await as(FRIEND, "delete from public.fridge_items")).affectedRows).toBe(0);
    await expect(as(FRIEND, insertMilk(DEV))).rejects.toThrow(/row-level security/);
    await expect(as(DEV, `update public.fridge_items set user_id = '${FRIEND}'`)).rejects.toThrow(/row-level security/);
    expect((await as(DEV, "select name from public.fridge_items")).rows).toEqual([{ name: "Milk" }]);
  });

  it("shows signed-out visitors nothing", async () => {
    await expect(as(null, "select * from public.fridge_items")).rejects.toThrow(/permission denied/);
    await expect(as(null, insertMilk(DEV))).rejects.toThrow(/permission denied/);
  });

  it("deletes a fridge along with its account", async () => {
    await db.exec(`delete from auth.users where id = '${DEV}'`);
    expect((await db.query("select * from public.fridge_items")).rows).toEqual([]);
  });
});
