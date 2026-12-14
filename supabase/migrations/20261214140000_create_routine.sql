-- Creating a routine (#5): the next number, to prefill "Rutina #N", and an atomic insert with days and items.

-- The number the user's next routine will get. Counts deleted routines too, like assign_routine_number().
create function next_routine_number()
returns int
language sql stable security invoker set search_path = public as $$
  select coalesce(max(number), 0) + 1 from routines where user_id = auth.uid()
$$;

-- Creates a routine with its days and exercises in one transaction: if anything fails, no half-made routine is left.
-- p_routine: { name, trainer, goal, notes, days: [{ label, items: [{ exercise_id, sets_min, sets_max, reps_min, reps_max,
--   duration_min_s, duration_max_s, load_type, load_min, load_max, load_label, warmup_sets, warmup_reps, notes }] }] }.
-- Days and items keep the array order. Each item's name comes from the catalog.
-- With p_active the routine becomes the active one from p_started_on (the user's local date); otherwise it stays planned.
create function create_routine(p_routine jsonb, p_active boolean default false, p_started_on date default current_date)
returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_routine_id uuid;
  v_day_id uuid;
  v_day record;
begin
  if auth.uid() is null then
    raise exception 'create_routine: no user is logged in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(coalesce(p_routine->'days', '[]')) d
    where jsonb_array_length(coalesce(d->'items', '[]')) > 0
  ) then
    raise exception 'create_routine: at least one day needs an exercise' using errcode = 'check_violation';
  end if;

  -- A blank name becomes "Rutina #N" in assign_routine_number().
  insert into routines (name, trainer, goal, notes)
  values (
    trim(p_routine->>'name'),
    nullif(trim(p_routine->>'trainer'), ''),
    nullif(trim(p_routine->>'goal'), ''),
    nullif(trim(p_routine->>'notes'), '')
  )
  returning id into v_routine_id;

  for v_day in
    select d.value as body, d.ordinality - 1 as position
    from jsonb_array_elements(p_routine->'days') with ordinality d
  loop
    insert into routine_days (routine_id, label, position)
    values (v_routine_id, trim(v_day.body->>'label'), v_day.position)
    returning id into v_day_id;

    -- An unknown exercise leaves name null and fails the insert (not_null_violation).
    insert into routine_items (
      day_id, position, kind, exercise_id, name,
      sets_min, sets_max, reps_min, reps_max, duration_min_s, duration_max_s,
      load_type, load_min, load_max, load_label, warmup_sets, warmup_reps, notes
    )
    select
      v_day_id, i.ordinality - 1, 'exercise', (i.value->>'exercise_id')::uuid, e.name,
      (i.value->>'sets_min')::int, (i.value->>'sets_max')::int,
      (i.value->>'reps_min')::int, (i.value->>'reps_max')::int,
      (i.value->>'duration_min_s')::int, (i.value->>'duration_max_s')::int,
      coalesce((i.value->>'load_type')::load_type, e.default_load_type, 'kg'),
      (i.value->>'load_min')::numeric, (i.value->>'load_max')::numeric,
      nullif(trim(i.value->>'load_label'), ''),
      (i.value->>'warmup_sets')::int, (i.value->>'warmup_reps')::int,
      nullif(trim(i.value->>'notes'), '')
    from jsonb_array_elements(coalesce(v_day.body->'items', '[]')) with ordinality i
    left join exercises e on e.id = (i.value->>'exercise_id')::uuid
    order by i.ordinality;
  end loop;

  if p_active then
    perform activate_routine(v_routine_id, p_started_on);
  end if;
  return v_routine_id;
end $$;

-- Only logged-in users: anon does not create routines.
-- Hosted Supabase can grant anon execute on new functions directly, so revoking from public is not enough.
revoke execute on function next_routine_number() from public, anon;
revoke execute on function create_routine(jsonb, boolean, date) from public, anon;
grant execute on function next_routine_number() to authenticated;
grant execute on function create_routine(jsonb, boolean, date) to authenticated;
