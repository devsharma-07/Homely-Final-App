// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ALLERGIES, DIETS, GOALS } from "../src/data/catalog";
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

describe("preferences rules", () => {
  const insert = (owner: string, diet = "Vegan", goals = "{Eat Healthier}", allergies = "{nuts}") =>
    `insert into public.preferences values ('${owner}', '${diet}', '${goals}', 2000, '${allergies}', '{Indian}', '{tofu}')`;

  it("lets people reach only their own, and visitors none", async () => {
    await as(DEV, insert(DEV));
    expect((await as(FRIEND, "select * from public.preferences")).rows).toEqual([]);
    expect((await as(FRIEND, "update public.preferences set diet = 'Keto'")).affectedRows).toBe(0);
    await expect(as(FRIEND, insert(DEV))).rejects.toThrow(/row-level security/);
    await expect(as(DEV, `update public.preferences set user_id = '${FRIEND}'`)).rejects.toThrow(/row-level security/);
    await expect(as(null, "select * from public.preferences")).rejects.toThrow(/permission denied/);
    expect((await as(DEV, "select diet from public.preferences")).rows).toEqual([{ diet: "Vegan" }]);
  });

  it("takes every choice the app offers, and nothing made up", async () => {
    await db.exec("delete from public.preferences");
    const list = (values: readonly string[]) => `{${values.map((value) => `"${value}"`).join(",")}}`;
    for (const diet of DIETS) {
      await as(FRIEND, insert(FRIEND, diet, list(GOALS), list(ALLERGIES)));
      await db.exec("delete from public.preferences");
    }
    await expect(as(FRIEND, insert(FRIEND, "Carnivore"))).rejects.toThrow(/check constraint/);
    await expect(as(FRIEND, insert(FRIEND, "Vegan", "{}"))).rejects.toThrow(/check constraint/);
    await expect(as(FRIEND, insert(FRIEND, "Vegan", "{Eat Healthier}", "{homework}"))).rejects.toThrow(/check constraint/);
  });
});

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
});

describe("deleting an account", () => {
  const TABLES = ["fridge_items", "preferences", "ai_usage"];
  const ownersIn = async (table: string) => (await db.query<{ user_id: string }>(`select user_id from public.${table}`)).rows.map((row) => row.user_id);

  it("removes the caller and everything of theirs, and nobody else", async () => {
    for (const table of TABLES) await db.exec(`delete from public.${table}`);
    for (const person of [DEV, FRIEND]) {
      await as(person, insertMilk(person));
      await as(person, `insert into public.preferences values ('${person}', 'Vegan', '{Eat Healthier}', 2000, '{}', '{}', '{}')`);
      await as(person, "select public.start_ai_use('scan', (now() at time zone 'utc')::date)");
    }
    await expect(as(null, "select public.delete_my_account()")).rejects.toThrow(/permission denied/);
    await expect(as(DEV, "delete from auth.users")).rejects.toThrow(/permission denied/);

    await as(DEV, "select public.delete_my_account()");
    for (const table of TABLES) expect(await ownersIn(table)).toEqual([FRIEND]);
    expect((await db.query("select id from auth.users")).rows).toEqual([{ id: FRIEND }]);
  });

  it("covers every table, so a new one can't be forgotten", async () => {
    const { rows } = await db.query<{ table_name: string }>("select table_name from information_schema.tables where table_schema = 'public'");
    expect(rows.map((row) => row.table_name).sort()).toEqual([...TABLES].sort());
  });
});
