-- Daily AI limits, counted per account instead of per browser.
-- Run it once in the Supabase dashboard: SQL Editor > New query > paste > Run.

create table public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The person's own calendar day, so limits reset at their midnight.
  day date not null,
  feature text not null check (feature in ('scan', 'recipes', 'nutrition', 'import', 'folder-picks', 'meal-plan')),
  -- Counted before the AI is asked, and never given back.
  tries integer not null default 0 check (tries >= 0),
  -- Counted once the AI has answered. This is what people see, so a failed scan doesn't cost them one.
  used integer not null default 0 check (used >= 0),
  primary key (user_id, day, feature)
);

-- People can see their own counts but never write them: only the functions below can, and those only count up.
alter table public.ai_usage enable row level security;

create policy "People see their own AI usage" on public.ai_usage
  for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.ai_usage from anon, authenticated;
grant select on public.ai_usage to authenticated;

-- The limits themselves. src/scanLimit.ts shows the same numbers; a test checks that they match.
create function public.ai_daily_limit(p_feature text) returns integer
language sql immutable set search_path = '' as $$
  select case p_feature
    when 'scan' then 10
    when 'recipes' then 10
    when 'nutrition' then 30
    when 'import' then 10
    when 'folder-picks' then 20
    when 'meal-plan' then 10
  end
$$;

-- Asks to use the AI once. Answers 'ok', 'limit' (all used today) or 'tries' (too many failed tries today).
-- "security definer" lets it write to the table on behalf of someone who can't.
create function public.start_ai_use(p_feature text, p_day date) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  daily integer := public.ai_daily_limit(p_feature);
  today_utc date := (now() at time zone 'utc')::date;
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if daily is null then raise exception 'Unknown AI feature' using errcode = '22023'; end if;
  -- Everywhere on Earth is within a day of UTC, so any other date is made up and gets no fresh allowance.
  if p_day is null or abs(p_day - today_utc) > 1 then raise exception 'That is not today' using errcode = '22023'; end if;

  insert into public.ai_usage (user_id, day, feature) values (me, p_day, p_feature) on conflict do nothing;
  -- Checking and counting in one statement: two requests at the same moment can't both take the last try.
  update public.ai_usage set tries = tries + 1
    where user_id = me and day = p_day and feature = p_feature and used < daily and tries < daily * 3;
  if found then return 'ok'; end if;
  if exists (select 1 from public.ai_usage where user_id = me and day = p_day and feature = p_feature and used >= daily) then
    return 'limit';
  end if;
  return 'tries';
end
$$;

-- Records that the AI answered.
create function public.finish_ai_use(p_feature text, p_day date) returns void
language sql security definer set search_path = '' as $$
  update public.ai_usage set used = used + 1
    where user_id = auth.uid() and day = p_day and feature = p_feature and used < tries
$$;

revoke all on function public.ai_daily_limit(text) from public, anon, authenticated;
revoke all on function public.start_ai_use(text, date) from public, anon;
revoke all on function public.finish_ai_use(text, date) from public, anon;
grant execute on function public.start_ai_use(text, date) to authenticated;
grant execute on function public.finish_ai_use(text, date) to authenticated;
