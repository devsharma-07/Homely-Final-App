-- Each person's preferences: one row per account. No row means they haven't done the welcome questions yet.
-- Run it once in the Supabase dashboard: SQL Editor > New query > paste > Run.

create table public.preferences (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  diet text not null check (diet in ('Omnivore', 'Vegetarian', 'Vegan', 'Pescatarian', 'Keto', 'Paleo')),
  -- Short lists that are always read and saved together with the rest, so arrays rather than tables of their own.
  goals text[] not null check (
    cardinality(goals) between 1 and 6
    and goals <@ array['Weight Loss', 'Muscle Gain', 'Increase Protein', 'Reduce Sugar', 'Eat Healthier', 'Maintain Weight']
  ),
  calorie_goal integer not null check (calorie_goal between 800 and 6000),
  allergies text[] not null check (
    cardinality(allergies) <= 7
    and allergies <@ array['dairy', 'gluten', 'eggs', 'nuts', 'soy', 'fish', 'shellfish']
  ),
  cuisines text[] not null check (cardinality(cuisines) <= 40 and char_length(array_to_string(cuisines, ',')) <= 1000),
  -- Typed by hand, so anything goes, up to 20 foods.
  favorite_foods text[] not null check (cardinality(favorite_foods) <= 20 and char_length(array_to_string(favorite_foods, ',')) <= 1000)
);

alter table public.preferences enable row level security;

create policy "People see their own preferences" on public.preferences
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "People add their own preferences" on public.preferences
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "People change their own preferences" on public.preferences
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.preferences from anon, authenticated;
grant select, insert, update on public.preferences to authenticated;
