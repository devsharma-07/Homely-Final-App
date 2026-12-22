// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Runs the real migration in a real Postgres (inside this process), so the access rules themselves are tested.
const DEV = "11111111-1111-4111-8111-111111111111";
const FRIEND = "22222222-2222-4222-8222-222222222222";
const MILK = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  // The parts of Supabase the migration relies on.
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    insert into auth.users values ('${DEV}'), ('${FRIEND}');
  `);
  await db.exec(readFileSync("supabase/migrations/20261222000000_fridge_items.sql", "utf8"));
}, 60_000);
afterAll(() => db.close());

/** Runs one statement the way Supabase does for a signed-in person, or a visitor when `userId` is null. */
async function as(userId: string | null, statement: string) {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${userId ? "authenticated" : "anon"}; set local request.jwt.claim.sub = '${userId ?? ""}';`);
    return tx.query<{ name: string }>(statement);
  });
}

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
