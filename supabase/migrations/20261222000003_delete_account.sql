-- Lets people delete their own account, for good.
-- Run it once in the Supabase dashboard: SQL Editor > New query > paste > Run.

-- Only the database owner may touch auth.users, so this runs as the owner ("security definer"). It takes no
-- input: the account it deletes is always the caller's own. Every other table refers to auth.users with
-- "on delete cascade", so the fridge, preferences, and AI counts go with it.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  delete from auth.users where id = auth.uid();
end
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
