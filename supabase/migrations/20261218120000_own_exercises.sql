-- Own exercises (#33): a user creates their own exercises. They stay private to their author until the admin publishes them,
-- and they are deleted logically (deleted_at), so routines and history that point to one keep showing it.

-- published_at: null = private to its author; set = visible to every user. Only the admin sets it.
-- deleted_at: logical delete. Search hides deleted rows; reading by id does not, so history keeps working.
alter table exercises add column published_at timestamptz, add column deleted_at timestamptz;

-- The current catalog stays published, as of its creation (created_at is not null).
update exercises set published_at = created_at;

-- Rows are published by default, so the catalog import (scripts/import-free-exercise-db.ts) and the admin's direct inserts
-- keep producing visible rows without naming the column. A user's row is never published: create_exercise inserts
-- published_at = null explicitly, and the insert policy rejects any user row that is published, including one that
-- omitted the column and took this default (it fails closed instead of leaking).
alter table exercises alter column published_at set default now();

-- RLS. Each user reads the published exercises plus their own; creates, edits and logically deletes only their own while
-- unpublished; the admin does everything. Reading does not filter deleted_at (history must keep showing a deleted exercise);
-- search and listings do. anon keeps having no access: it has no table grant and these policies are for authenticated.
-- A user's slug must follow the create_exercise scheme (ends in '-u-' and 8 hex characters), so a user cannot take a slug
-- a later catalog import needs (such as 'fedb-...') and make it fail on the unique constraint.
drop policy exercises_read on exercises;
drop policy exercises_write on exercises;

create policy exercises_select on exercises for select to authenticated
  using (published_at is not null or created_by = auth.uid() or is_admin());

create policy exercises_insert on exercises for insert to authenticated
  with check (is_admin() or (created_by = auth.uid() and source = 'user' and published_at is null and deleted_at is null
                              and slug ~ '-u-[0-9a-f]{8}$'));

-- An author edits (and logically deletes) their own exercise only while it is unpublished, and cannot publish it,
-- change its source, hand it to someone else or move its slug out of the user scheme.
create policy exercises_update on exercises for update to authenticated
  using (is_admin() or (created_by = auth.uid() and published_at is null))
  with check (is_admin() or (created_by = auth.uid() and source = 'user' and published_at is null
                              and slug ~ '-u-[0-9a-f]{8}$'));

-- Users delete logically (update deleted_at); a hard delete is admin-only.
create policy exercises_delete on exercises for delete to authenticated
  using (is_admin());

-- Foreign keys skip RLS, so without this a user holding the id of another user's unpublished exercise could reference it
-- from their own routine items or series. The check runs with the caller's rights (security invoker): an exercise the
-- caller cannot read is rejected with the same foreign_key_violation as a missing one, so the error does not reveal that
-- it exists. Contexts that bypass RLS (postgres, service_role) see every row and pass.
-- An update that keeps the same exercise is not checked, so an existing reference never blocks editing its row.
-- A routine item without a name is left alone: the NOT NULL check that follows rejects it, which is how create_routine and
-- update_routine report an unknown exercise (they take the name from a join on exercises, under RLS).
create function ensure_exercise_visible()
returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.exercise_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.exercise_id = old.exercise_id then
      return new;
    end if;
  end if;
  if tg_table_name = 'routine_items' then
    if new.name is null then
      return new;
    end if;
  end if;
  if not exists (select 1 from exercises where id = new.exercise_id) then
    raise exception 'exercise % not found', new.exercise_id using errcode = 'foreign_key_violation';
  end if;
  return new;
end $$;

create trigger routine_items_exercise_visible before insert or update of exercise_id on routine_items
  for each row execute function ensure_exercise_visible();
create trigger set_logs_exercise_visible before insert or update of exercise_id on set_logs
  for each row execute function ensure_exercise_visible();

-- Search shows only non-deleted exercises. Visibility (published or own) comes from RLS: the function is security invoker.
-- create or replace keeps the function's existing grants.
create or replace function search_exercises(q text, max_results int default 20)
returns setof exercises
language sql stable security invoker set search_path = public, extensions as $$
  select e.*
  from exercises e
  where e.deleted_at is null
    and (unaccent(exercise_search_text(e)) % unaccent(lower(q))
         or unaccent(exercise_search_text(e)) like '%' || unaccent(lower(q)) || '%')
  order by similarity(unaccent(exercise_search_text(e)), unaccent(lower(q))) desc
  limit max_results
$$;

-- Creates an exercise of the logged-in user: source 'user', created_by = the user, unpublished and not deleted.
-- p_exercise: { name, muscle_groups: [text], equipment, default_load_type }. The name is required; blank muscle groups
-- are dropped; a blank equipment is stored as null; the load type defaults to 'kg'.
-- The slug is the unaccented, lowercased name with every run of non-alphanumerics turned into '-', plus '-u-' and 8 random
-- hex characters. Catalog slugs never carry that suffix, so a user slug does not take one the catalog may need, and two
-- exercises with the same name get different slugs. Other users' slugs are invisible under RLS, so a clash is detected by
-- the unique constraint and retried with a new suffix.
-- It returns the stored row, so the client needs no second read: a read that failed after the create committed would
-- report an error for an exercise that exists, and a retry would duplicate it.
-- Errors: insufficient_privilege (no user), not_null_violation (blank name). A malformed value (an unknown load type,
-- muscle groups that are not an array of text) raises the usual cast errors (22P02, 22023, ...).
create function create_exercise(p_exercise jsonb)
returns exercises
language plpgsql security invoker set search_path = public, extensions as $$
declare
  v_name text := trim(p_exercise->>'name');
  v_base text;
  v_muscle_groups text[];
  v_row exercises;
  v_attempt int := 0;
begin
  if auth.uid() is null then
    raise exception 'create_exercise: no user is logged in' using errcode = 'insufficient_privilege';
  end if;
  if v_name is null or v_name = '' then
    raise exception 'create_exercise: an exercise needs a name' using errcode = 'not_null_violation';
  end if;

  v_muscle_groups := array(
    select trim(m.value)
    from jsonb_array_elements_text(coalesce(p_exercise->'muscle_groups', '[]')) with ordinality m
    where trim(m.value) <> ''
    order by m.ordinality
  );
  v_base := coalesce(nullif(trim(both '-' from regexp_replace(lower(unaccent(v_name)), '[^a-z0-9]+', '-', 'g')), ''), 'ejercicio');

  loop
    begin
      insert into exercises (name, slug, muscle_groups, equipment, default_load_type, source, created_by, published_at, deleted_at)
      values (
        v_name,
        v_base || '-u-' || left(replace(gen_random_uuid()::text, '-', ''), 8),
        v_muscle_groups,
        nullif(trim(p_exercise->>'equipment'), ''),
        coalesce(nullif(trim(p_exercise->>'default_load_type'), '')::load_type, 'kg'),
        'user',
        auth.uid(),
        null,
        null
      )
      returning * into v_row;
      return v_row;
    exception when unique_violation then
      v_attempt := v_attempt + 1;
      if v_attempt >= 3 then
        raise;
      end if;
    end;
  end loop;
end $$;

-- Only logged-in users: anon does not create exercises (see create_routine for why anon is revoked explicitly).
revoke execute on function create_exercise(jsonb) from public, anon;
grant execute on function create_exercise(jsonb) to authenticated;
