-- Homely's first table: what's in each person's fridge.
-- Run it once in the Supabase dashboard: SQL Editor > New query > paste > Run.

create table public.fridge_items (
  -- Whose fridge it is. The policies below refuse any other user's ID. Deleting an account deletes its fridge.
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Made in the browser, so an item can be added before the server has answered.
  id uuid not null,
  name text not null check (char_length(name) between 1 and 200),
  category text not null check (category in ('Produce', 'Dairy', 'Protein', 'Grains', 'Condiments', 'Frozen', 'Drinks', 'Other')),
  quantity double precision not null check (quantity >= 0),
  unit text not null check (char_length(unit) <= 60),
  -- A calendar date with no time zone: food expires on a day, not at a moment.
  expiry date not null,
  added_at timestamptz not null,
  expiry_source text check (expiry_source in ('scan', 'manual', 'grocery', 'sample', 'typed')),
  expiry_note text check (char_length(expiry_note) <= 500),
  package_amount double precision check (package_amount > 0),
  package_unit text check (char_length(package_unit) <= 60),
  amount_left double precision check (amount_left >= 0),
  level text check (level in ('full', 'half', 'low', 'empty')),
  -- The user comes first, so this key also makes "everything in my fridge" fast to look up.
  primary key (user_id, id)
);

-- Row-level security: the database itself checks who owns every row, so even someone calling
-- it directly with the public key only ever reaches their own fridge.
alter table public.fridge_items enable row level security;

create policy "People see their own fridge" on public.fridge_items
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "People add to their own fridge" on public.fridge_items
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "People change their own fridge" on public.fridge_items
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "People delete from their own fridge" on public.fridge_items
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Signed-out visitors (anon) get nothing at all.
revoke all on public.fridge_items from anon, authenticated;
grant select, insert, update, delete on public.fridge_items to authenticated;
