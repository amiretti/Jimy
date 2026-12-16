-- Editing a routine (#6): the routine is edited in place and the days and items that stay keep their ids.
-- session_items.routine_item_id cascades on delete, so removing an item would erase the "done" or "skipped"
-- marks of past sessions. A removed day or item with history is archived instead (archived_at), and stops
-- showing; one without history is deleted.

alter table routine_days  add column archived_at timestamptz;
alter table routine_items add column archived_at timestamptz;

-- Duplicating copies the routine as it shows today: archived days and items stay behind.
-- create or replace keeps the function's existing grants.
create or replace function duplicate_routine(p_routine_id uuid, p_name text)
returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  new_routine uuid;
  d record;
  new_day uuid;
begin
  insert into routines (name) values (p_name) returning id into new_routine;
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

-- Replaces a routine's fields, days and items in one transaction: if anything fails, nothing changes.
-- p_routine: { name, trainer, goal, notes, started_on, ended_on, days: [{ id, label, items: [{ id, kind, exercise_id, name,
--   superset_group, sets_min, sets_max, reps_min, reps_max, duration_min_s, duration_max_s, load_type, load_min, load_max,
--   load_label, warmup_sets, warmup_reps, per_side, variants, notes }] }] }.
-- The payload is the whole routine as the editor shows it: a missing field is stored as null (or its default).
-- Days and items keep the array order (0-based positions). An id keeps that day or item; a null id adds one.
-- An item may move to another day of the same routine. A note's name is its text. An exercise item keeps its stored name
-- (the trainer's wording) while its exercise stays the same; a new item, or one whose exercise changed, takes the catalog name.
-- A non-archived day or item of the routine that is not in the payload is removed. It is archived when it has history:
-- a day with a session or with an item that has session marks; an item with session marks. Otherwise it is deleted.
-- The active flag and the number never change here; the date checks of routines reject invalid dates.
-- Errors: insufficient_privilege (no user), no_data_found (routine missing, not the user's or deleted),
-- check_violation (blank name, no exercise left, invalid dates), foreign_key_violation (a day or item id that is not
-- a non-archived day or item of this routine), unique_violation (the same day or item id twice),
-- not_null_violation (unknown exercise, blank note or blank label). Malformed values (an id that is not a uuid, a
-- non-numeric number, an unknown kind or load type, a bad date, days or items that are not arrays) raise the usual
-- cast errors (22P02, 22007, 22023, ...). Every error rolls the whole call back.
-- A note sent without a load type has none.
create function update_routine(p_routine_id uuid, p_routine jsonb)
returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_days jsonb := coalesce(p_routine->'days', '[]');
  v_name text := trim(p_routine->>'name');
  v_day record;
  v_day_id uuid;
  v_day_ids uuid[] := '{}';
  v_item_ids uuid[] := '{}';
begin
  if auth.uid() is null then
    raise exception 'update_routine: no user is logged in' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from routines where id = p_routine_id and user_id = auth.uid() and deleted_at is null for update;
  if not found then
    raise exception 'update_routine: routine % not found', p_routine_id using errcode = 'no_data_found';
  end if;
  if v_name is null or v_name = '' then
    raise exception 'update_routine: a routine needs a name' using errcode = 'check_violation';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(v_days) d, jsonb_array_elements(coalesce(d.value->'items', '[]')) i
    where coalesce(i.value->>'kind', 'exercise') = 'exercise'
  ) then
    raise exception 'update_routine: at least one day needs an exercise' using errcode = 'check_violation';
  end if;

  -- Ids must name non-archived rows of this routine (RLS hides other users' rows), each one once.
  if exists (
    select 1 from jsonb_array_elements(v_days) d
    where d.value->>'id' is not null
      and not exists (select 1 from routine_days rd
                      where rd.id = (d.value->>'id')::uuid and rd.routine_id = p_routine_id and rd.archived_at is null)
  ) then
    raise exception 'update_routine: a day is not part of this routine' using errcode = 'foreign_key_violation';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_days) d, jsonb_array_elements(coalesce(d.value->'items', '[]')) i
    where i.value->>'id' is not null
      and not exists (select 1 from routine_items ri join routine_days rd on rd.id = ri.day_id
                      where ri.id = (i.value->>'id')::uuid and rd.routine_id = p_routine_id
                        and ri.archived_at is null and rd.archived_at is null)
  ) then
    raise exception 'update_routine: an item is not part of this routine' using errcode = 'foreign_key_violation';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_days) d
    where d.value->>'id' is not null
    group by (d.value->>'id')::uuid having count(*) > 1
  ) or exists (
    select 1 from jsonb_array_elements(v_days) d, jsonb_array_elements(coalesce(d.value->'items', '[]')) i
    where i.value->>'id' is not null
    group by (i.value->>'id')::uuid having count(*) > 1
  ) then
    raise exception 'update_routine: the same day or item appears twice' using errcode = 'unique_violation';
  end if;

  update routines set
    name       = v_name,
    trainer    = nullif(trim(p_routine->>'trainer'), ''),
    goal       = nullif(trim(p_routine->>'goal'), ''),
    notes      = nullif(trim(p_routine->>'notes'), ''),
    started_on = (p_routine->>'started_on')::date,
    ended_on   = (p_routine->>'ended_on')::date
  where id = p_routine_id;

  for v_day in
    select d.value as body, d.ordinality - 1 as position
    from jsonb_array_elements(v_days) with ordinality d
  loop
    v_day_id := (v_day.body->>'id')::uuid;
    if v_day_id is null then
      insert into routine_days (routine_id, label, position)
      values (p_routine_id, nullif(trim(v_day.body->>'label'), ''), v_day.position)
      returning id into v_day_id;
    else
      update routine_days set label = nullif(trim(v_day.body->>'label'), ''), position = v_day.position where id = v_day_id;
    end if;
    v_day_ids := v_day_ids || v_day_id;

    -- Kept items are updated through the conflict on their id; new ones get a fresh id.
    with saved as (
      insert into routine_items (
        id, day_id, position, kind, exercise_id, name, superset_group,
        sets_min, sets_max, reps_min, reps_max, duration_min_s, duration_max_s,
        load_type, load_min, load_max, load_label, warmup_sets, warmup_reps, per_side, variants, notes
      )
      select
        coalesce((i.value->>'id')::uuid, gen_random_uuid()), v_day_id, i.ordinality - 1, k.kind,
        (i.value->>'exercise_id')::uuid,
        case
          when k.kind = 'note' then nullif(trim(i.value->>'name'), '')
          when cur.kind = 'exercise' and cur.exercise_id = (i.value->>'exercise_id')::uuid then cur.name
          else e.name
        end,
        (i.value->>'superset_group')::int,
        (i.value->>'sets_min')::int, (i.value->>'sets_max')::int,
        (i.value->>'reps_min')::int, (i.value->>'reps_max')::int,
        (i.value->>'duration_min_s')::int, (i.value->>'duration_max_s')::int,
        coalesce((i.value->>'load_type')::load_type, case when k.kind = 'note' then 'none'::load_type end, e.default_load_type, 'kg'),
        (i.value->>'load_min')::numeric, (i.value->>'load_max')::numeric,
        nullif(trim(i.value->>'load_label'), ''),
        (i.value->>'warmup_sets')::int, (i.value->>'warmup_reps')::int,
        coalesce((i.value->>'per_side')::boolean, false),
        (i.value->>'variants')::int,
        nullif(trim(i.value->>'notes'), '')
      from jsonb_array_elements(coalesce(v_day.body->'items', '[]')) with ordinality i
      cross join lateral (select coalesce((i.value->>'kind')::item_kind, 'exercise') as kind) k
      left join exercises e on e.id = (i.value->>'exercise_id')::uuid
      left join routine_items cur on cur.id = (i.value->>'id')::uuid
      on conflict (id) do update set
        day_id = excluded.day_id, position = excluded.position, kind = excluded.kind,
        exercise_id = excluded.exercise_id, name = excluded.name, superset_group = excluded.superset_group,
        sets_min = excluded.sets_min, sets_max = excluded.sets_max,
        reps_min = excluded.reps_min, reps_max = excluded.reps_max,
        duration_min_s = excluded.duration_min_s, duration_max_s = excluded.duration_max_s,
        load_type = excluded.load_type, load_min = excluded.load_min, load_max = excluded.load_max,
        load_label = excluded.load_label, warmup_sets = excluded.warmup_sets, warmup_reps = excluded.warmup_reps,
        per_side = excluded.per_side, variants = excluded.variants, notes = excluded.notes
      returning id
    )
    select v_item_ids || coalesce(array_agg(id), '{}') into v_item_ids from saved;
  end loop;

  -- Removed days and items. Lock them first: inserting a session that points to a day, or a mark that points to an item,
  -- takes a key-share lock on that row for its foreign key, which conflicts with for update. Once locked, no new history
  -- can reach them until this transaction ends, so the archive-or-delete decision below cannot go stale: a concurrent
  -- mark either committed before the lock (and the checks below see it) or waits and then fails on the deleted row.
  -- The deletes still re-check history, so a removed row with history is never deleted.
  perform 1 from routine_days rd
  where rd.routine_id = p_routine_id and rd.archived_at is null and rd.id <> all(v_day_ids)
  for update;
  perform 1 from routine_items ri join routine_days rd on rd.id = ri.day_id
  where rd.routine_id = p_routine_id and ri.archived_at is null and ri.id <> all(v_item_ids)
  for update of ri;

  -- Removed days, after the kept items have moved out of them. A day with history is archived with its items.
  with archived as (
    update routine_days rd set archived_at = now()
    where rd.routine_id = p_routine_id and rd.archived_at is null and rd.id <> all(v_day_ids)
      and (exists (select 1 from sessions s where s.routine_day_id = rd.id)
           or exists (select 1 from routine_items ri join session_items si on si.routine_item_id = ri.id
                      where ri.day_id = rd.id))
    returning rd.id
  )
  update routine_items ri set archived_at = now()
  from archived a
  where ri.day_id = a.id and ri.archived_at is null;
  delete from routine_days rd
  where rd.routine_id = p_routine_id and rd.archived_at is null and rd.id <> all(v_day_ids)
    and not exists (select 1 from sessions s where s.routine_day_id = rd.id)
    and not exists (select 1 from routine_items ri join session_items si on si.routine_item_id = ri.id
                    where ri.day_id = rd.id);

  -- Removed items of the kept days: archived when a session marked them, deleted otherwise.
  update routine_items ri set archived_at = now()
  from routine_days rd
  where rd.id = ri.day_id and rd.routine_id = p_routine_id and ri.archived_at is null and ri.id <> all(v_item_ids)
    and exists (select 1 from session_items si where si.routine_item_id = ri.id);
  delete from routine_items ri
  using routine_days rd
  where rd.id = ri.day_id and rd.routine_id = p_routine_id and ri.archived_at is null and ri.id <> all(v_item_ids)
    and not exists (select 1 from session_items si where si.routine_item_id = ri.id);
end $$;

-- Only logged-in users: anon does not edit routines (see create_routine for why anon is revoked explicitly).
revoke execute on function update_routine(uuid, jsonb) from public, anon;
grant execute on function update_routine(uuid, jsonb) to authenticated;
