-- Keepalive for the free plan: a trivial call the scheduled workflow can make with the anon key.
-- It reads no table, so anon still has no access to data.
create or replace function public.keepalive() returns boolean
language sql stable set search_path = '' as $$ select true $$;

revoke execute on function public.keepalive() from public;
grant execute on function public.keepalive() to anon;
