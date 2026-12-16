-- Deleting a routine (#7): the delete is logical (deleted_at) and a deleted routine can be restored from the trash.
-- No row is ever deleted: sessions, series, session marks, days and items stay, so the history and progress are kept.

-- Deletes a routine logically. The active routine cannot be deleted: activate another one first.
-- Errors: insufficient_privilege (no user), no_data_found (routine missing, not the user's or already deleted),
-- check_violation (the routine is the active one).
create function delete_routine(p_routine_id uuid)
returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_active boolean;
begin
  if auth.uid() is null then
    raise exception 'delete_routine: no user is logged in' using errcode = 'insufficient_privilege';
  end if;
  -- The lock makes a concurrent activate_routine of this routine wait: it then sees it deleted, or this sees it active.
  select active into v_active from routines
  where id = p_routine_id and user_id = auth.uid() and deleted_at is null
  for update;
  if not found then
    raise exception 'delete_routine: routine % not found', p_routine_id using errcode = 'no_data_found';
  end if;
  if v_active then
    raise exception 'delete_routine: the active routine cannot be deleted' using errcode = 'check_violation';
  end if;
  update routines set deleted_at = now() where id = p_routine_id;
end $$;

-- Restores a deleted routine as it was: planned or ended, never active (the user can activate it afterwards).
-- Errors: insufficient_privilege (no user), no_data_found (routine missing, not the user's or not deleted).
create function restore_routine(p_routine_id uuid)
returns void
language plpgsql security invoker set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'restore_routine: no user is logged in' using errcode = 'insufficient_privilege';
  end if;
  update routines set deleted_at = null
  where id = p_routine_id and user_id = auth.uid() and deleted_at is not null;
  if not found then
    raise exception 'restore_routine: routine % not found', p_routine_id using errcode = 'no_data_found';
  end if;
end $$;

-- Activating sets the dates: the previous one ends and the new one starts (if it had not started).
-- p_on is the user's local date, sent by the app (current_date is UTC on the server).
-- The routine is checked first, so a rejected call leaves the previous active routine untouched. Before #7 a missing or
-- foreign id silently changed nothing but still ended the previous routine; now it raises.
-- Errors: insufficient_privilege (no user), no_data_found (routine missing, not the user's or deleted).
-- create or replace keeps the function's existing grants.
create or replace function activate_routine(p_routine_id uuid, p_on date default current_date)
returns void
language plpgsql security invoker set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'activate_routine: no user is logged in' using errcode = 'insufficient_privilege';
  end if;
  -- The lock makes a concurrent delete_routine of this routine wait: it then sees it active, or this sees it deleted.
  perform 1 from routines where id = p_routine_id and user_id = auth.uid() and deleted_at is null for update;
  if not found then
    raise exception 'activate_routine: routine % not found', p_routine_id using errcode = 'no_data_found';
  end if;
  update routines set active = false, ended_on = greatest(p_on, started_on)
  where user_id = auth.uid() and active and id <> p_routine_id;
  update routines set active = true, started_on = coalesce(started_on, p_on), ended_on = null
  where id = p_routine_id and user_id = auth.uid();
end $$;

-- Only logged-in users: anon does not delete or restore routines (see create_routine for why anon is revoked explicitly).
revoke execute on function delete_routine(uuid) from public, anon;
revoke execute on function restore_routine(uuid) from public, anon;
grant execute on function delete_routine(uuid) to authenticated;
grant execute on function restore_routine(uuid) to authenticated;

-- activate_routine was executable by everyone since it was created; anon has no routine to activate.
revoke execute on function activate_routine(uuid, date) from public, anon;
grant execute on function activate_routine(uuid, date) to authenticated;
