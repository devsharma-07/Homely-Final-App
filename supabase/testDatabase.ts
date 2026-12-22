import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";

export const DEV = "11111111-1111-4111-8111-111111111111";
export const FRIEND = "22222222-2222-4222-8222-222222222222";

/** A real Postgres (inside this process) with every migration run, and two people in it. */
export async function createTestDatabase(): Promise<PGlite> {
  const db = new PGlite();
  // The parts of Supabase the migrations rely on, including its habit of opening new functions to everyone.
  await db.exec(`
    create role anon; create role authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    insert into auth.users values ('${DEV}'), ('${FRIEND}');
  `);
  for (const file of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  return db;
}

/** Runs one statement the way Supabase does for a signed-in person, or a visitor when `userId` is null. */
export async function runAs<Row>(db: PGlite, userId: string | null, statement: string) {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${userId ? "authenticated" : "anon"}; set local request.jwt.claim.sub = '${userId ?? ""}';`);
    return tx.query<Row>(statement);
  });
}
