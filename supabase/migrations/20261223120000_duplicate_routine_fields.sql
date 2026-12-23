-- Duplicating a routine (#56) is now how the app loads a new trainer routine from an existing one, so the copy also keeps
-- the routine's trainer, goal and notes. The source must be one of the user's non-deleted routines: before, a routine the
-- caller could not see (another user's, under RLS) or a deleted one produced an empty or stale copy instead of an error.
-- The copy stays planned (inactive, no dates) and takes the next number; archived days and items stay behind.
-- Errors: insufficient_privilege (no user), no_data_found (routine missing, not the user's or deleted).
create or replace function duplicate_routine(p_routine_id uuid, p_name text)
returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  src routines;
  new_routine uuid;
  d record;
  new_day uuid;
begin
  if auth.uid() is null then
    raise exception 'duplicate_routine: no user is logged in' using errcode = 'insufficient_privilege';
  end if;
  select * into src from routines where id = p_routine_id and user_id = auth.uid() and deleted_at is null;
  if not found then
    raise exception 'duplicate_routine: routine % not found', p_routine_id using errcode = 'no_data_found';
  end if;

  insert into routines (name, trainer, goal, notes) values (p_name, src.trainer, src.goal, src.notes)
  returning id into new_routine;
  for d in select * from routine_days where routine_id = p_routine_id and archived_at is null order by position loop
    insert into routine_days (routine_id, label, position) values (new_routine, d.label, d.position) returning id into new_day;
    insert into routine_items (day_id, position, kind, exercise_id, name, superset_group, sets_min, sets_max, reps_min, reps_max,
                               duration_min_s, duration_max_s, load_type, load_min, load_max, load_label, warmup_sets, warmup_reps,
                               per_side, variants, notes)
    select new_day, position, kind, exercise_id, name, superset_group, sets_min, sets_max, reps_min, reps_max,
           duration_min_s, duration_max_s, load_type, load_min, load_max, load_label, warmup_sets, warmup_reps,
           per_side, variants, notes
    from routine_items where day_id = d.id and archived_at is null;
  end loop;
  return new_routine;
end $$;

-- Only logged-in users (see create_routine for why anon is revoked explicitly).
revoke execute on function duplicate_routine(uuid, text) from public, anon;
grant execute on function duplicate_routine(uuid, text) to authenticated;
