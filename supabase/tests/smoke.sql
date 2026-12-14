-- Smoke test del schema contra un Postgres local con un stub de auth (no es para Supabase).
-- Uso: ver README, sección "Validar el SQL".
create schema auth;
set search_path = public, extensions;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create role authenticated nologin;
create role anon nologin;
grant usage on schema public to anon;
grant usage on schema auth, public to authenticated;
grant execute on all functions in schema auth to authenticated;

\ir ../migrations/20261126173620_init.sql
\ir ../migrations/20261126173633_read_models.sql
\ir ../migrations/20261126173709_seed_routine.sql
\ir ../migrations/20261213200326_grant_authenticated.sql
\ir ../migrations/20261213210143_keepalive.sql
\ir ../migrations/20261213211500_routine_model.sql
\ir ../migrations/20261214140000_create_routine.sql

grant execute on all functions in schema public to authenticated;
-- En Supabase, authenticated ya tiene acceso a extensions.
grant usage on schema extensions to authenticated;
grant execute on all functions in schema extensions to authenticated;
insert into auth.users values ('11111111-1111-1111-1111-111111111111'), ('22222222-2222-2222-2222-222222222222');

set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);

do $$
declare
  r_old uuid; r_new uuid; r_x uuid; s uuid; bench uuid; n int;
begin
  r_old := seed_initial_routine();
  assert (select (number, name, started_on, ended_on, active) is not distinct from (1, 'Rutina noviembre 2026', date '2026-11-23', null::date, true)
          from routines where id = r_old), 'seed: número 1, inicio 23/11, activa y sin fin';
  select count(*) into n from routine_items i join routine_days d on d.id = i.day_id where d.routine_id = r_old;
  assert n = 31, format('seed: esperaba 31 ítems, hay %s', n);
  assert not exists (select 1 from routine_items where kind = 'exercise' and exercise_id is null), 'seed: ítems sin ejercicio';

  select id into bench from exercises where slug = 'press-de-banco-plano';
  insert into sessions (routine_day_id) select id from routine_days where routine_id = r_old and label = 'B' returning id into s;
  insert into set_logs (session_id, exercise_id, set_number, kind, reps, load)
  select s, bench, g, case when g = 0 then 'warmup'::set_kind else 'work' end, 8, 40 + g * 2.5 from generate_series(0, 3) g;

  select jsonb_array_length(sets) into n from last_performances(array[bench]);
  assert n = 4, 'last_performances: esperaba 4 series';
  assert (select count(*) from last_performances(array[bench], s)) = 0, 'last_performances: no excluye la sesión actual';
  assert (select count(*) from exercise_history(bench)) = 1, 'exercise_history';
  assert (select name from search_exercises('bulgaras', 1)) = 'Sentadilla búlgara', 'búsqueda sin tildes';
  assert (select name from search_exercises('dorsal', 1)) = 'Jalón al pecho prono', 'búsqueda por alias';

  r_new := duplicate_routine(r_old, 'Rutina diciembre');
  select count(*) into n from routine_items i join routine_days d on d.id = i.day_id where d.routine_id = r_new;
  assert n = 31, format('duplicar: esperaba 31 ítems, hay %s', n);
  assert (select (number, started_on, ended_on) is not distinct from (2, null::date, null::date) from routines where id = r_new),
    'duplicar: la copia queda planificada (sin fechas) con el número 2';

  perform activate_routine(r_new, '2026-12-13');
  assert (select active from routines where id = r_new) and not (select active from routines where id = r_old), 'activar/archivar';
  assert (select ended_on from routines where id = r_old) = '2026-12-13', 'activar: la anterior recibe la fecha de fin';
  assert (select (started_on, ended_on) is not distinct from (date '2026-12-13', null::date) from routines where id = r_new),
    'activar: la nueva recibe la fecha de inicio y no tiene fin';

  insert into routines (name) values (null) returning id into r_x;
  assert (select (number, name) = (3, 'Rutina #3') from routines where id = r_x), 'nombre por defecto: Rutina #3';
  insert into routines (name) values ('  ') returning id into r_x;
  assert (select name from routines where id = r_x) = 'Rutina #4', 'nombre en blanco: Rutina #4';
  insert into routines (name, number) values ('Pisando el número', 1) returning id into r_x;
  assert (select number from routines where id = r_x) = 5, 'el número lo asigna la base, no el cliente';
  update routines set number = 99 where id = r_x;
  assert (select number from routines where id = r_x) = 5, 'el número no se puede cambiar';
  begin
    delete from routines where id = r_x;
    raise exception 'una rutina no se puede borrar de verdad (el delete es lógico)';
  exception when insufficient_privilege then null;
  end;

  begin
    update routines set ended_on = '2026-12-01' where id = r_new;
    raise exception 'invariante: una rutina activa no puede tener fecha de fin';
  exception when check_violation then null;
  end;
  begin
    update routines set started_on = '2026-12-10', ended_on = '2026-12-01' where id = r_x;
    raise exception 'invariante: el fin no puede ser anterior al inicio';
  exception when check_violation then null;
  end;

  begin
    insert into exercises (name, slug) values ('X', 'x');
    raise exception 'catálogo: un no-admin pudo insertar';
  exception when insufficient_privilege then null;
  end;
  raise notice 'usuario 1: OK';
end $$;

select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  assert (select count(*) from routines) = 0, 'RLS: el usuario 2 ve rutinas ajenas';
  assert (select count(*) from set_logs) = 0, 'RLS: el usuario 2 ve series ajenas';
  assert (select count(*) from exercises) > 0, 'el catálogo es visible para todos';
  insert into routines (name) values (null);
  assert (select (number, name) = (1, 'Rutina #1') from routines), 'la numeración es por usuario';
  raise notice 'usuario 2 (RLS): OK';
end $$;

-- Crear una rutina (#5): número siguiente, alta atómica con días e ítems, y activación opcional.
do $$
declare
  bench uuid; squat uuid; r_plan uuid; r_a uuid; r_b uuid; deleted uuid; n int;
begin
  select id into bench from exercises where slug = 'press-de-banco-plano';
  select id into squat from exercises where name = 'Sentadilla búlgara';
  assert next_routine_number() = 2, 'next_routine_number: el usuario 2 ya tiene la rutina 1';

  r_plan := create_routine(jsonb_build_object(
    'name', '  ', 'trainer', ' Profe Ana ', 'goal', '', 'notes', 'Descanso 90 s',
    'days', jsonb_build_array(
      jsonb_build_object('label', 'A', 'items', jsonb_build_array(
        jsonb_build_object('exercise_id', bench, 'sets_min', 4, 'sets_max', 4, 'reps_min', 8, 'reps_max', 10,
                           'load_type', 'kg', 'load_min', 40, 'warmup_sets', 2, 'warmup_reps', 12, 'notes', 'Bajar lento'),
        jsonb_build_object('exercise_id', squat, 'sets_min', 3, 'duration_min_s', 30))),
      jsonb_build_object('label', 'B', 'items', '[]'::jsonb))));
  assert (select (number, name, trainer, goal, notes, active, started_on) is not distinct from
                 (2, 'Rutina #2', 'Profe Ana', null::text, 'Descanso 90 s', false, null::date)
          from routines where id = r_plan), 'create_routine: nombre por defecto, campos limpios y planificada';
  assert (select array_agg(label order by position) from routine_days where routine_id = r_plan) = array['A', 'B'],
    'create_routine: los días respetan el orden';
  assert (select (i.position, i.kind, i.name, i.sets_min, i.sets_max, i.reps_min, i.reps_max, i.load_type, i.load_min,
                  i.warmup_sets, i.warmup_reps, i.notes)
                 is not distinct from (0, 'exercise'::item_kind, e.name, 4, 4, 8, 10, 'kg'::load_type, 40::numeric, 2, 12, 'Bajar lento')
          from routine_items i join routine_days d on d.id = i.day_id join exercises e on e.id = i.exercise_id
          where d.routine_id = r_plan and i.exercise_id = bench), 'create_routine: prescripción y nombre del catálogo';
  assert (select (i.position, i.duration_min_s, i.load_type) = (1, 30, e.default_load_type)
          from routine_items i join routine_days d on d.id = i.day_id join exercises e on e.id = i.exercise_id
          where d.routine_id = r_plan and i.exercise_id = squat), 'create_routine: sin tipo de carga usa el del catálogo';

  r_a := create_routine(jsonb_build_object('name', 'Fuerza', 'days', jsonb_build_array(
    jsonb_build_object('label', 'A', 'items', jsonb_build_array(jsonb_build_object('exercise_id', bench))))),
    true, '2026-12-14');
  assert (select (active, started_on, ended_on) is not distinct from (true, date '2026-12-14', null::date) from routines where id = r_a),
    'create_routine: activa desde la fecha elegida';
  r_b := create_routine(jsonb_build_object('name', 'Hipertrofia', 'days', jsonb_build_array(
    jsonb_build_object('label', 'A', 'items', jsonb_build_array(jsonb_build_object('exercise_id', squat))))),
    true, '2026-12-20');
  assert (select (active, ended_on) is not distinct from (false, date '2026-12-20') from routines where id = r_a),
    'create_routine: la activa anterior termina cuando empieza la nueva';
  assert (select count(*) from routines where active) = 1, 'create_routine: una sola activa';

  select count(*) into n from routines;
  begin
    perform create_routine(jsonb_build_object('name', 'Vacía', 'days', jsonb_build_array(
      jsonb_build_object('label', 'A', 'items', '[]'::jsonb))));
    raise exception 'create_routine: aceptó una rutina sin ejercicios';
  exception when check_violation then null;
  end;
  begin
    perform create_routine(jsonb_build_object('name', 'Fantasma', 'days', jsonb_build_array(
      jsonb_build_object('label', 'A', 'items', jsonb_build_array(jsonb_build_object('exercise_id', bench))),
      jsonb_build_object('label', 'B', 'items', jsonb_build_array(jsonb_build_object('exercise_id', gen_random_uuid()))))));
    raise exception 'create_routine: aceptó un ejercicio que no está en el catálogo';
  exception when not_null_violation then null;
  end;
  assert (select count(*) from routines) = n, 'create_routine: un alta fallida no deja una rutina a medias';

  update routines set deleted_at = now() where id = r_plan;
  assert next_routine_number() = 5, 'next_routine_number: cuenta las rutinas eliminadas';
  raise notice 'crear rutina: OK';
end $$;

select set_config('request.jwt.claims', '{"app_metadata":{"role":"admin"}}', false);
do $$ begin
  insert into exercises (name, slug) values ('Prueba admin', 'prueba-admin');
  raise notice 'admin escribe catálogo: OK';
end $$;

-- anon: solo puede llamar a keepalive(), no lee datos.
reset role;
set role anon;
do $$ begin
  assert keepalive(), 'keepalive: anon no pudo llamarla';
  begin
    perform 1 from exercises;
    raise exception 'anon: pudo leer el catálogo';
  exception when insufficient_privilege then null;
  end;
  begin
    perform next_routine_number();
    raise exception 'anon: pudo llamar a next_routine_number';
  exception when insufficient_privilege then null;
  end;
  begin
    perform create_routine('{}');
    raise exception 'anon: pudo llamar a create_routine';
  exception when insufficient_privilege then null;
  end;
  raise notice 'anon (keepalive): OK';
end $$;
