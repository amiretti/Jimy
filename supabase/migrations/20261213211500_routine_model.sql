-- Routine model (epic #3): start and end dates, trainer, goal, notes, a sequential
-- number per user (default name "Rutina #N") and the column for logical delete.

-- Start date: when the routine started being trained. Null means "planned".
alter table routines rename column valid_from to started_on;
alter table routines alter column started_on drop default;
alter table routines alter column started_on drop not null;
-- Routines that were never activated (duplicated but not used) are planned.
update routines set started_on = null where not active and archived_at is null;

-- End date: when it was replaced by another one. Replaces archived_at ("stopped being active").
alter table routines add column ended_on date;
update routines set ended_on = greatest(started_on, archived_at::date) where archived_at is not null;
alter table routines drop column archived_at;

alter table routines
  add column trainer    text,
  add column goal       text,
  add column notes      text,
  add column number     int,
  add column deleted_at timestamptz;  -- logical delete (#7)

-- Existing routines are numbered by creation order.
update routines r set number = n.seq
from (select id, row_number() over (partition by user_id order by created_at, id) as seq from routines) n
where n.id = r.id;
alter table routines alter column number set not null;
alter table routines add constraint routines_user_number unique (user_id, number);

-- Invariants of the dates.
alter table routines add constraint routines_dates_order
  check (ended_on is null or (started_on is not null and ended_on >= started_on));
alter table routines add constraint routines_active_dates
  check (not active or (started_on is not null and ended_on is null));

-- The number is never reused: it cannot be changed, routines are never hard-deleted by users
-- (deletion is logical, #7) and concurrent inserts of the same user are serialized.
-- Blank names get "Rutina #N".
create or replace function assign_routine_number() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('routines_number:' || new.user_id::text));
  select coalesce(max(r.number), 0) + 1 into new.number from public.routines r where r.user_id = new.user_id;
  if new.name is null or btrim(new.name) = '' then
    new.name := 'Rutina #' || new.number;
  end if;
  return new;
end $$;
create trigger routines_assign_number before insert on routines
  for each row execute function assign_routine_number();

create or replace function keep_routine_number() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.number := old.number;
  return new;
end $$;
create trigger routines_keep_number before update of number on routines
  for each row execute function keep_routine_number();

-- Deleting an account still cascades (referential actions do not check privileges).
revoke delete on routines from authenticated;

-- Activating sets the dates: the previous one ends and the new one starts (if it had not started).
-- p_on is the user's local date, sent by the app (current_date is UTC on the server).
drop function activate_routine(uuid);
create function activate_routine(p_routine_id uuid, p_on date default current_date)
returns void
language plpgsql security invoker set search_path = public as $$
begin
  update routines set active = false, ended_on = greatest(p_on, started_on)
  where user_id = auth.uid() and active and id <> p_routine_id;
  update routines set active = true, started_on = coalesce(started_on, p_on), ended_on = null
  where id = p_routine_id and user_id = auth.uid();
end $$;

-- seed_initial_routine referenced valid_from: same function, renamed column.
-- Crea la rutina de noviembre 2026 para el usuario logueado (se llama una vez desde la app).
create or replace function seed_initial_routine()
returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  r uuid; a uuid; b uuid; c uuid;
begin
  if auth.uid() is null then raise exception 'Requiere usuario logueado'; end if;
  if exists (select 1 from routines where user_id = auth.uid()) then
    raise exception 'El usuario ya tiene rutinas cargadas';
  end if;

  insert into routines (name, started_on, active) values ('Rutina noviembre 2026', '2026-11-23', true) returning id into r;
  insert into routine_days (routine_id, label, position) values (r, 'A', 0) returning id into a;
  insert into routine_days (routine_id, label, position) values (r, 'B', 1) returning id into b;
  insert into routine_days (routine_id, label, position) values (r, 'C', 2) returning id into c;

  insert into routine_items (day_id, position, kind, exercise_id, name, superset_group,
                             sets_min, sets_max, reps_min, reps_max, duration_min_s, duration_max_s,
                             load_type, load_min, load_max, load_label, warmup_sets, warmup_reps, per_side, variants, notes)
  select v.day_id, v.position, v.kind::item_kind, e.id, v.name, v.superset_group,
         v.sets_min, v.sets_max, v.reps_min, v.reps_max, v.dmin, v.dmax,
         v.load_type::load_type, v.load_min, v.load_max, v.load_label, v.wsets, v.wreps, v.per_side, v.variants, v.notes
  from (values
    -- Día A
    (a, 1, 'note',     null,                              'Elongo c/t',                      null, null, null, null, null, 20, 30, 'none', null, null, null, null, null, false, null, 'Elongación 2×20-30 s'),
    (a, 2, 'exercise', 'abdominales-largos',              'Abdominales largos',              null, 3, 3, 8, 12,  null, null, 'kg', 6, 15, null, null, null, false, null, null),
    (a, 3, 'exercise', 'equilibrio-a-1-pie',              'Equilibrio a 1 pie',              null, 3, 3, 10, 10, null, null, 'kg', 5, 20, null, null, null, true,  null, null),
    (a, 4, 'exercise', 'extension-de-cuadriceps',         'Cuádriceps',                      null, 4, 4, 10, 13, null, null, 'kg', 25, 65, null, null, null, false, null, null),
    (a, 5, 'exercise', 'gemelos-power',                   'Gemelos power',                   null, 3, 4, 10, 13, null, null, 'kg', 25, 60, null, null, null, false, null, null),
    (a, 6, 'exercise', 'jalon-al-pecho-prono',            'Dorsal prona',                    null, 4, 4, 6, 8,   null, null, 'kg', 35, 75, null, null, null, false, null, null),
    (a, 7, 'exercise', 'remo-agarre-neutro',              'Remo neutro',                     null, 3, 3, 10, 12, null, null, 'kg', 15, 35, null, null, null, false, null, null),
    (a, 8, 'exercise', 'curl-martillo',                   'Hammer',                          null, 3, 3, 10, 12, null, null, 'kg', 10, 30, null, null, null, false, null, null),
    (a, 9, 'exercise', 'triceps-con-barra',               'Tríceps barra',                   null, 3, 3, 12, 15, null, null, 'kg', 20, 45, null, null, null, false, null, null),
    (a,10, 'note',     null,                              'Foam + elongo',                   null, null, null, null, null, null, null, 'none', null, null, null, null, null, false, null, 'Espalda y piernas'),
    -- Día B
    (b, 1, 'exercise', 'extension-de-cadera',             'Hip ext c/t',                     null, 2, 3, 7, 10,  null, null, 'band', null, null, 'violeta', null, null, false, null, null),
    (b, 2, 'exercise', 'abdominales-con-rodillas',        'Abd c/t rod.',                    null, 2, 3, 12, 20, null, null, 'bodyweight', null, null, null, null, null, false, null, null),
    (b, 3, 'exercise', 'peso-muerto-rumano',              'Peso muerto rumano',              null, 3, 3, 7, 10,  null, null, 'kg', 25, 60, null, null, null, false, null, null),
    (b, 4, 'exercise', 'curl-de-isquios',                 'Isquios',                         null, 3, 3, 8, 12,  null, null, 'kg', 15, 35, null, null, null, false, null, null),
    (b, 5, 'exercise', 'press-de-banco-plano',            'Banco plano',                     null, 3, 3, 6, 8,   null, null, 'kg', 30, 60, null, 1, 10, false, null, null),
    (b, 6, 'exercise', 'aperturas-en-maquina',            'Aperturas en máquina',            null, 3, 3, 10, 12, null, null, 'kg', 15, 40, null, null, null, false, null, null),
    (b, 7, 'exercise', 'pallof-en-polea',                 'Pallof polea',                    null, 3, 3, 7, 10,  null, null, 'kg', 10, 25, null, null, null, false, null, 'Alternar variantes'),
    (b, 8, 'exercise', 'vuelo-lateral',                   'Vuelo lateral',                   1,    3, 3, 7, 10,  null, null, 'kg', 6, 12, null, null, null, false, null, null),
    (b, 9, 'exercise', 'curl-de-biceps-con-barra',        'Bíceps barra',                    1,    3, 3, 10, 13, null, null, 'kg', 15, 30, null, null, null, false, null, null),
    (b,10, 'exercise', 'unilateral-pared-a-1-pie',        'Unilateral pared a 1 pie',        null, 3, 5, 7, 10,  null, null, 'kg', 3, 9, null, null, null, true, 3, null),
    -- Día C
    (c, 1, 'exercise', 'elevacion-de-cadera-en-maquina',  'Elev. cad. máq.',                 null, 3, 3, 10, 13, null, null, 'kg', 40, 80, null, 1, 10, false, null, null),
    (c, 2, 'exercise', 'sentadilla-bulgara',              'Búlgaras',                        null, 3, 3, 5, 7,   null, null, 'kg', null, 15, 'sin', null, null, true, null, null),
    (c, 3, 'exercise', 'salto-de-gemelos',                'Salto gemelos',                   null, 1, 1, 10, 10, null, null, 'bodyweight', null, null, null, null, null, true, 3, null),
    (c, 4, 'exercise', 'salto-al-cajon',                  'Salto cajón',                     null, 3, 3, 5, 8,   null, null, 'bodyweight', null, null, null, null, null, false, null, null),
    (c, 5, 'exercise', 'press-militar',                   'Press militar',                   null, 4, 4, 6, 8,   null, null, 'kg', 15, 35, null, null, null, false, null, null),
    (c, 6, 'exercise', 'remo-supino-en-polea',            'Remo supino en polea',            null, 4, 4, 7, 10,  null, null, 'kg', 40, 75, null, null, null, false, null, null),
    (c, 7, 'exercise', 'press-de-banco-inclinado',        'B. inc. power',                   null, 3, 3, 7, 10,  null, null, 'kg', 2.5, 15, null, null, null, false, null, null),
    (c, 8, 'exercise', 'triceps-invertido-a-1-brazo',     'Tríceps inv. a 1 brazo',          null, 3, 3, 8, 12,  null, null, 'kg', 5, 20, null, null, null, true, null, null),
    (c, 9, 'exercise', 'abdominales',                     'Abdominales',                     null, 3, 3, 25, 35, null, null, 'bodyweight', null, null, null, null, null, false, null, 'Confirmar nombre con el profe'),
    (c,10, 'exercise', 'plancha-caminando',               'Plancha caminando',               null, 1, 1, 10, 15, null, null, 'bodyweight', null, null, null, null, null, false, null, null),
    (c,11, 'note',     null,                              'Foam + elongo',                   null, null, null, null, null, null, null, 'none', null, null, null, null, null, false, null, 'Espalda, piernas, glúteos y abdominales')
  ) as v(day_id, position, kind, slug, name, superset_group, sets_min, sets_max, reps_min, reps_max, dmin, dmax,
         load_type, load_min, load_max, load_label, wsets, wreps, per_side, variants, notes)
  left join exercises e on e.slug = v.slug;

  return r;
end $$;
