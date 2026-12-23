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
\ir ../migrations/20261215120000_update_routine.sql
\ir ../migrations/20261216120000_delete_routine.sql
\ir ../migrations/20261218120000_own_exercises.sql
\ir ../migrations/20261223120000_duplicate_routine_fields.sql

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

-- Editar una rutina (#6): en el lugar, con los mismos ids, sin borrar el historial.
do $$
declare
  bench uuid; squat uuid; press uuid; r uuid; r_other uuid; r_deleted uuid; r_copy uuid;
  d_a uuid; d_b uuid; d_c uuid; d_d uuid; d_e uuid;
  i_a_bench uuid; i_a_squat uuid; i_note uuid; i_b_press uuid; i_c_bench uuid; i_d_squat uuid;
  i_new_press uuid; i_e_squat uuid; other_day uuid; other_item uuid; foreign_item uuid;
  s_a uuid; s_c uuid; s_b uuid; r_seed uuid; v_number int; snap jsonb; payload jsonb; bad jsonb;
  -- The routine as it is stored (archived rows included), to prove a failed edit changes nothing.
  snapshot_sql constant text := $q$
    select jsonb_build_object(
      'routine', (select to_jsonb(t) from routines t where t.id = $1),
      'days',    (select jsonb_agg(to_jsonb(t) order by t.id) from routine_days t where t.routine_id = $1),
      'items',   (select jsonb_agg(to_jsonb(t) order by t.id)
                  from routine_items t join routine_days d on d.id = t.day_id where d.routine_id = $1))
  $q$;
  -- The same, without positions: what a round trip may not change.
  content_sql constant text := $q$
    select jsonb_build_object(
      'routine', (select to_jsonb(t) from routines t where t.id = $1),
      'days',    (select jsonb_agg(to_jsonb(t) - 'position' order by t.id) from routine_days t where t.routine_id = $1),
      'items',   (select jsonb_agg(to_jsonb(t) - 'position' order by t.id)
                  from routine_items t join routine_days d on d.id = t.day_id where d.routine_id = $1))
  $q$;
  -- The payload the editor would send back for the routine as it shows today (no archived rows).
  export_sql constant text := $q$
    select jsonb_build_object(
      'name', r.name, 'trainer', r.trainer, 'goal', r.goal, 'notes', r.notes,
      'started_on', r.started_on, 'ended_on', r.ended_on,
      'days', (select jsonb_agg(jsonb_build_object('id', d.id, 'label', d.label, 'items',
                 coalesce((select jsonb_agg(to_jsonb(i) - 'day_id' - 'position' - 'archived_at' order by i.position)
                           from routine_items i where i.day_id = d.id and i.archived_at is null), '[]'))
               order by d.position)
               from routine_days d where d.routine_id = r.id and d.archived_at is null))
    from routines r where r.id = $1
  $q$;
begin
  select id into bench from exercises where slug = 'press-de-banco-plano';
  select id into squat from exercises where slug = 'sentadilla-bulgara';
  select id into press from exercises where slug = 'press-militar';
  select id into r_other from routines where name = 'Hipertrofia';
  select id into r_deleted from routines where deleted_at is not null;
  select i.id, d.id into other_item, other_day from routine_items i join routine_days d on d.id = i.day_id where d.routine_id = r_other;
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
  select id into foreign_item from routine_items limit 1;
  perform set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
  assert foreign_item is not null and other_item is not null, 'editar: faltan datos de otra rutina y de otro usuario';

  -- A: banco (con marca), búlgaras (superserie) y una nota; B: press; C: banco (día con sesión); D: búlgaras (sin historial).
  r := create_routine(jsonb_build_object('name', 'Edición', 'days', jsonb_build_array(
    jsonb_build_object('label', 'A', 'items', jsonb_build_array(
      jsonb_build_object('exercise_id', bench), jsonb_build_object('exercise_id', squat))),
    jsonb_build_object('label', 'B', 'items', jsonb_build_array(jsonb_build_object('exercise_id', press))),
    jsonb_build_object('label', 'C', 'items', jsonb_build_array(jsonb_build_object('exercise_id', bench))),
    jsonb_build_object('label', 'D', 'items', jsonb_build_array(jsonb_build_object('exercise_id', squat))))),
    true, '2026-12-21');
  select number into v_number from routines where id = r;
  select id into d_a from routine_days where routine_id = r and label = 'A';
  select id into d_b from routine_days where routine_id = r and label = 'B';
  select id into d_c from routine_days where routine_id = r and label = 'C';
  select id into d_d from routine_days where routine_id = r and label = 'D';
  select id into i_a_bench from routine_items where day_id = d_a and exercise_id = bench;
  select id into i_a_squat from routine_items where day_id = d_a and exercise_id = squat;
  select id into i_b_press from routine_items where day_id = d_b;
  select id into i_c_bench from routine_items where day_id = d_c;
  select id into i_d_squat from routine_items where day_id = d_d;
  update routine_items set name = 'Búlgaras', superset_group = 1, per_side = true, variants = 3 where id = i_a_squat;
  insert into routine_items (day_id, position, kind, name, load_type, notes)
  values (d_a, 2, 'note', 'Elongo', 'none', 'Elongación') returning id into i_note;
  insert into sessions (routine_day_id) values (d_a) returning id into s_a;
  insert into session_items (session_id, routine_item_id, status) values (s_a, i_a_bench, 'done');
  insert into sessions (routine_day_id) values (d_c) returning id into s_c;

  -- Days B, A and a new E; búlgaras moves from A to B; press and banco A are removed; C and D are removed.
  perform update_routine(r, jsonb_build_object(
    'name', ' Edición 2 ', 'trainer', ' Profe Leo ', 'goal', '  ', 'notes', 'Nuevas',
    'started_on', '2026-12-22', 'ended_on', null,
    'days', jsonb_build_array(
      jsonb_build_object('id', d_b, 'label', ' B ', 'items', jsonb_build_array(
        jsonb_build_object('id', i_a_squat, 'kind', 'exercise', 'exercise_id', squat, 'name', 'Ignorado',
                           'superset_group', 1, 'per_side', true, 'variants', 3, 'sets_min', 5, 'load_type', 'kg'),
        jsonb_build_object('exercise_id', press, 'sets_min', 3))),
      jsonb_build_object('id', d_a, 'label', 'A', 'items', jsonb_build_array(
        jsonb_build_object('id', i_note, 'kind', 'note', 'name', ' Elongo ', 'load_type', 'none', 'notes', 'Elongación'))),
      jsonb_build_object('id', null, 'label', 'E', 'items', jsonb_build_array(
        jsonb_build_object('kind', 'exercise', 'exercise_id', squat))))));

  assert (select (name, trainer, goal, notes, started_on, ended_on, active, number) is not distinct from
                 ('Edición 2', 'Profe Leo', null::text, 'Nuevas', date '2026-12-22', null::date, true, v_number)
          from routines where id = r), 'update_routine: campos limpios, fechas nuevas, sigue activa y con su número';
  select id into d_e from routine_days where routine_id = r and label = 'E';
  assert (select array_agg(id order by position) = array[d_b, d_a, d_e] and array_agg(position order by position) = array[0, 1, 2]
          from routine_days where routine_id = r and archived_at is null), 'update_routine: días en el orden del payload y con sus ids';
  assert (select label from routine_days where id = d_b) = 'B', 'update_routine: la etiqueta se guarda sin espacios';
  select id into i_new_press from routine_items where day_id = d_b and exercise_id = press;
  select id into i_e_squat from routine_items where day_id = d_e;
  assert i_new_press is not null and i_e_squat is not null, 'update_routine: agrega ítems a un día existente y a uno nuevo';
  assert (select array_agg(id order by position) = array[i_a_squat, i_new_press] and array_agg(position order by position) = array[0, 1]
          from routine_items where day_id = d_b and archived_at is null), 'update_routine: los ítems siguen el orden del payload';
  assert (select (day_id, name, sets_min, superset_group, per_side, variants, archived_at) is not distinct from
                 (d_b, 'Búlgaras', 5, 1, true, 3, null::timestamptz)
          from routine_items where id = i_a_squat), 'update_routine: el ítem movido conserva su id, su nombre del profe, superserie, por lado y variantes';
  assert (select (name, load_type, sets_min) = ('Press militar', 'kg'::load_type, 3) from routine_items where id = i_new_press),
    'update_routine: un ítem nuevo toma nombre y carga del catálogo';
  assert (select (day_id, position, kind, name, load_type, notes, archived_at) is not distinct from
                 (d_a, 0, 'note'::item_kind, 'Elongo', 'none'::load_type, 'Elongación', null::timestamptz)
          from routine_items where id = i_note), 'update_routine: la nota sigue siendo una nota';
  assert not exists (select 1 from routine_items where id = i_b_press), 'update_routine: un ítem sin historial se borra';
  assert (select (day_id, archived_at is not null) = (d_a, true) from routine_items where id = i_a_bench),
    'update_routine: un ítem con historial se archiva';
  assert (select status from session_items where session_id = s_a and routine_item_id = i_a_bench) = 'done',
    'update_routine: la marca de la sesión pasada sigue';
  assert (select archived_at is not null from routine_days where id = d_c)
     and (select archived_at is not null from routine_items where id = i_c_bench), 'update_routine: un día con sesión se archiva con sus ítems';
  assert (select routine_day_id from sessions where id = s_c) = d_c, 'update_routine: la sesión sigue apuntando al día archivado';
  assert not exists (select 1 from routine_days where id = d_d) and not exists (select 1 from routine_items where id = i_d_squat),
    'update_routine: un día sin historial se borra con sus ítems';

  -- Sending back what the editor shows changes nothing: notes, superset, per side and variants survive.
  execute snapshot_sql using r into snap;
  execute export_sql using r into payload;
  perform update_routine(r, payload);
  execute snapshot_sql using r into bad;
  assert bad = snap, 'update_routine: reenviar la rutina sin cambios no cambia nada';

  -- Reorder: E, B, A, and within B the press goes first.
  payload := jsonb_set(payload, '{days}', jsonb_build_array(payload->'days'->2,
    jsonb_set(payload->'days'->0, '{items}', jsonb_build_array(payload->'days'->0->'items'->1, payload->'days'->0->'items'->0)),
    payload->'days'->1));
  perform update_routine(r, payload);
  assert (select array_agg(id order by position) = array[d_e, d_b, d_a] from routine_days where routine_id = r and archived_at is null),
    'update_routine: reordena los días';
  assert (select array_agg(id order by position) = array[i_new_press, i_a_squat] from routine_items where day_id = d_b and archived_at is null),
    'update_routine: reordena los ítems';

  -- Changing the exercise of a kept item takes the new exercise's catalog name; the id stays.
  perform update_routine(r, jsonb_set(jsonb_set(payload, '{days,0,items,0,exercise_id}', to_jsonb(press)),
                                      '{days,0,items,0,name}', '"Ignorado"'));
  assert (select (exercise_id, name) = (press, 'Press militar') from routine_items where id = i_e_squat),
    'update_routine: cambiar el ejercicio toma el nombre del catálogo';
  execute export_sql using r into payload;


  -- Every rejected edit leaves the routine exactly as it was.
  execute snapshot_sql using r into snap;
  foreach bad in array array[
    payload || '{"ended_on": "2026-12-30"}',
    payload || '{"started_on": null}',
    payload || '{"name": "  "}',
    payload || jsonb_build_object('name', 'Cambiado', 'days', jsonb_build_array(jsonb_build_object('label', 'A', 'items',
      jsonb_build_array(jsonb_build_object('kind', 'note', 'name', 'Solo una nota')))))
  ] loop
    begin
      perform update_routine(r, bad);
      raise exception 'update_routine: aceptó %', bad;
    exception when check_violation then null;
    end;
  end loop;
  foreach bad in array array[
    jsonb_set(payload || '{"name": "Cambiado"}', '{days,0,id}', to_jsonb(other_day)),
    jsonb_set(payload || '{"name": "Cambiado"}', '{days,0,items,0,id}', to_jsonb(other_item)),
    jsonb_set(payload || '{"name": "Cambiado"}', '{days,0,items,0,id}', to_jsonb(foreign_item)),
    jsonb_set(payload || '{"name": "Cambiado"}', '{days,0,items,0,id}', to_jsonb(i_a_bench)),
    jsonb_set(payload || '{"name": "Cambiado"}', '{days,0,id}', to_jsonb(d_c))
  ] loop
    begin
      perform update_routine(r, bad);
      raise exception 'update_routine: aceptó un id ajeno o archivado: %', bad;
    exception when foreign_key_violation then null;
    end;
  end loop;
  begin
    perform update_routine(r, jsonb_set(payload || '{"name": "Cambiado"}', '{days,1,items,1,id}', to_jsonb(i_new_press)));
    raise exception 'update_routine: aceptó el mismo ítem dos veces';
  exception when unique_violation then null;
  end;
  begin
    perform update_routine(r, jsonb_set(payload || '{"name": "Cambiado"}', '{days,1,label}', '"  "'));
    raise exception 'update_routine: aceptó un día sin etiqueta';
  exception when not_null_violation then null;
  end;
  execute snapshot_sql using r into bad;
  assert bad = snap, 'update_routine: una edición rechazada no cambia nada';
  assert exists (select 1 from routines where id = r_other and name = 'Hipertrofia'), 'update_routine: la otra rutina sigue igual';

  -- A finished routine: its end date cannot come before its start date.
  execute snapshot_sql using r_other into snap;
  execute export_sql using r_other into payload;
  assert (payload->>'ended_on') is not null and not (select active from routines where id = r_other), 'editar: la otra rutina terminó';
  begin
    perform update_routine(r_other, payload || jsonb_build_object('ended_on', (payload->>'started_on')::date - 1));
    raise exception 'update_routine: aceptó un fin anterior al inicio';
  exception when check_violation then null;
  end;
  execute snapshot_sql using r_other into bad;
  assert bad = snap, 'update_routine: un fin anterior al inicio no cambia nada';
  perform update_routine(r_other, payload || jsonb_build_object('ended_on', (payload->>'started_on')::date));
  assert (select ended_on = started_on from routines where id = r_other), 'update_routine: el fin puede ser igual al inicio';

  foreach r_copy in array array[r_deleted, gen_random_uuid()] loop
    begin
      perform update_routine(r_copy, payload);
      raise exception 'update_routine: editó una rutina eliminada o inexistente';
    exception when no_data_found then null;
    end;
  end loop;

  r_copy := duplicate_routine(r, 'Copia');
  assert (select array_agg(label order by position) = array['E', 'B', 'A'] from routine_days where routine_id = r_copy),
    'duplicar: no copia los días archivados';
  assert (select count(*) from routine_items i join routine_days d on d.id = i.day_id where d.routine_id = r_copy) = 4,
    'duplicar: no copia los ítems archivados';
  -- The seed routine (user 1) sent back as the editor exports it: only positions change (1-based to 0-based).
  -- Its trainer's names differ from the catalog, and notes, supersets, per side and variants must survive.
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
  select id into r_seed from routines where name = 'Rutina noviembre 2026';
  assert (select count(*) from routine_items i join routine_days d on d.id = i.day_id join exercises e on e.id = i.exercise_id
          where d.routine_id = r_seed and i.name <> e.name) > 0, 'editar: el seed tiene nombres del profe';
  execute content_sql using r_seed into snap;
  execute export_sql using r_seed into payload;
  perform update_routine(r_seed, payload);
  execute content_sql using r_seed into bad;
  assert bad = snap, 'update_routine: el seed reenviado solo cambia las posiciones';
  assert (select array_agg(position order by position) = array[0, 1, 2] from routine_days where routine_id = r_seed),
    'update_routine: el seed reenviado queda con posiciones desde 0';
  perform set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
  execute export_sql using r into payload;
  -- A new note sent without a load type has none (like the seed's notes), not kg.
  perform update_routine(r, jsonb_set(payload, '{days,2,items}',
    (payload->'days'->2->'items') || '[{"kind": "note", "name": "Elongar"}]'));
  assert (select i.load_type = 'none' from routine_items i join routine_days d on d.id = i.day_id
          where d.routine_id = r and i.kind = 'note' and i.name = 'Elongar' and i.archived_at is null),
    'update_routine: una nota nueva sin tipo de carga queda sin carga';
  execute export_sql using r into payload;

  -- A day with no session of its own that holds an item with marks is archived, not deleted:
  -- the press is marked in a session of day B, then moved to day E, then day E is removed.
  insert into sessions (routine_day_id) values (d_b) returning id into s_b;
  insert into session_items (session_id, routine_item_id, status) values (s_b, i_new_press, 'done');
  perform update_routine(r, jsonb_set(jsonb_set(payload,
    '{days,0,items}', (payload->'days'->0->'items') || jsonb_build_array(payload->'days'->1->'items'->0)),
    '{days,1,items}', jsonb_build_array(payload->'days'->1->'items'->1)));
  assert (select day_id from routine_items where id = i_new_press) = d_e, 'update_routine: el press marcado pasa al día E';
  execute export_sql using r into payload;
  perform update_routine(r, jsonb_set(payload, '{days}', (payload->'days') - 0));
  assert (select archived_at is not null from routine_days where id = d_e)
     and (select archived_at is not null from routine_items where id = i_new_press)
     and exists (select 1 from session_items where session_id = s_b and routine_item_id = i_new_press),
    'update_routine: un día sin sesión propia pero con un ítem marcado se archiva';
  execute export_sql using r into payload;
  raise notice 'editar rutina: OK';
end $$;

-- Eliminar una rutina (#7): delete lógico, sin borrar historial, y papelera para restaurar.
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$
declare
  r_ended uuid; r_plan uuid; r_active uuid; r_foreign uuid; r_id uuid;
  ended_row jsonb; plan_row jsonb; history text; routines_before text; snap text; n int;
  -- Everything a delete must keep: sessions, series, marks, days and items (the user's rows, RLS applies).
  history_sql constant text := $q$
    select md5(concat_ws('|',
      (select string_agg(to_jsonb(t)::text, ',' order by to_jsonb(t)::text) from sessions t),
      (select string_agg(to_jsonb(t)::text, ',' order by to_jsonb(t)::text) from set_logs t),
      (select string_agg(to_jsonb(t)::text, ',' order by to_jsonb(t)::text) from session_items t),
      (select string_agg(to_jsonb(t)::text, ',' order by to_jsonb(t)::text) from routine_days t),
      (select string_agg(to_jsonb(t)::text, ',' order by to_jsonb(t)::text) from routine_items t)))
  $q$;
  routines_sql constant text := $q$
    select md5(string_agg(to_jsonb(t)::text, ',' order by t.id)) from routines t
  $q$;
begin
  perform set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
  select id into r_foreign from routines where name = 'Hipertrofia';
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
  select id into r_ended from routines where name = 'Rutina noviembre 2026';
  select id into r_plan from routines where name = 'Rutina #3';
  select id into r_active from routines where active;
  assert r_foreign is not null and r_active is not null, 'eliminar: faltan datos';
  assert (select ended_on is not null and not active from routines where id = r_ended)
     and (select started_on is null from routines where id = r_plan), 'eliminar: faltan una rutina terminada y una planificada';
  assert exists (select 1 from sessions s join routine_days d on d.id = s.routine_day_id
                 join set_logs l on l.session_id = s.id where d.routine_id = r_ended), 'eliminar: la rutina terminada no tiene historial';
  select to_jsonb(t) into ended_row from routines t where id = r_ended;
  select to_jsonb(t) into plan_row from routines t where id = r_plan;

  -- Deleting a planned or an ended routine only sets deleted_at: no row is deleted.
  execute history_sql into history;
  perform delete_routine(r_plan);
  perform delete_routine(r_ended);
  assert (select deleted_at is not null and to_jsonb(t) - 'deleted_at' = plan_row - 'deleted_at' from routines t where id = r_plan),
    'delete_routine: la planificada queda eliminada y sin otros cambios';
  assert (select deleted_at is not null and to_jsonb(t) - 'deleted_at' = ended_row - 'deleted_at' from routines t where id = r_ended),
    'delete_routine: la terminada queda eliminada y sin otros cambios';
  execute history_sql into snap;
  assert snap = history, 'delete_routine: las sesiones, series, marcas, días e ítems se conservan';
  assert not exists (select 1 from routines where deleted_at is null and id in (r_plan, r_ended)),
    'delete_routine: las eliminadas no aparecen en el listado';
  assert (select count(*) from routines where deleted_at is not null) = 2, 'delete_routine: elimina solo esas dos';

  -- Rejected: the active routine (check_violation), an already deleted or missing one (no_data_found). Nothing changes.
  execute routines_sql into routines_before;
  begin
    perform delete_routine(r_active);
    raise exception 'delete_routine: eliminó la rutina activa';
  exception when check_violation then null;
  end;
  foreach r_id in array array[r_plan, gen_random_uuid(), r_foreign] loop
    begin
      perform delete_routine(r_id);
      raise exception 'delete_routine: eliminó una rutina eliminada, inexistente o ajena: %', r_id;
    exception when no_data_found then null;
    end;
  end loop;
  -- activate_routine rejects a deleted, missing or foreign routine before ending the active one.
  foreach r_id in array array[r_ended, gen_random_uuid(), r_foreign] loop
    begin
      perform activate_routine(r_id, '2026-12-30');
      raise exception 'activate_routine: activó una rutina eliminada, inexistente o ajena: %', r_id;
    exception when no_data_found then null;
    end;
  end loop;
  assert (select active and ended_on is null from routines where id = r_active),
    'activate_routine: la activa sigue activa y sin fecha de fin';
  execute routines_sql into snap;
  assert snap = routines_before, 'eliminar: un delete o una activación rechazados no cambian nada';

  -- User 2 cannot delete or restore user 1's routines (no_data_found, as if they did not exist).
  perform set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
  select count(*) into n from routines where deleted_at is not null;
  begin
    perform delete_routine(r_active);
    raise exception 'delete_routine: el usuario 2 eliminó una rutina ajena';
  exception when no_data_found then null;
  end;
  begin
    perform restore_routine(r_ended);
    raise exception 'restore_routine: el usuario 2 restauró una rutina ajena';
  exception when no_data_found then null;
  end;
  assert (select count(*) from routines where deleted_at is not null) = n, 'eliminar: el usuario 2 no cambió sus rutinas';
  perform set_config('request.jwt.claim.sub', '', false);
  begin
    perform delete_routine(r_active);
    raise exception 'delete_routine: funcionó sin usuario';
  exception when insufficient_privilege then null;
  end;
  begin
    perform restore_routine(r_ended);
    raise exception 'restore_routine: funcionó sin usuario';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
  execute routines_sql into snap;
  assert snap = routines_before, 'eliminar: otro usuario o sin usuario no cambian nada';

  -- Restoring brings it back as it was: not active, same dates.
  perform restore_routine(r_ended);
  assert (select to_jsonb(t) = ended_row from routines t where id = r_ended),
    'restore_routine: vuelve como estaba (sin deleted_at, no activa, mismas fechas)';
  assert exists (select 1 from routines where deleted_at is null and id = r_ended), 'restore_routine: vuelve al listado';
  foreach r_id in array array[r_ended, gen_random_uuid()] loop
    begin
      perform restore_routine(r_id);
      raise exception 'restore_routine: restauró una rutina no eliminada o inexistente: %', r_id;
    exception when no_data_found then null;
    end;
  end loop;
  -- A restored routine can be activated again.
  perform activate_routine(r_ended, '2026-12-30');
  assert (select active and ended_on is null from routines where id = r_ended)
     and (select (active, ended_on) = (false, date '2026-12-30') from routines where id = r_active),
    'activate_routine: una rutina restaurada se puede activar';
  perform activate_routine(r_active, '2026-12-30');
  raise notice 'eliminar rutina: OK';
end $$;

-- Ejercicios propios (#33): el usuario crea los suyos, quedan privados hasta que el admin los publica y se eliminan
-- de forma lógica (el historial los sigue mostrando).
do $$
declare
  u1 constant uuid := '11111111-1111-1111-1111-111111111111';
  u2 constant uuid := '22222222-2222-2222-2222-222222222222';
  exercises_sql constant text := 'select md5(coalesce(string_agg(to_jsonb(e)::text, '','' order by id), '''')) from exercises e';
  mine uuid; twin uuid; created exercises; r uuid; n int; stmt text; payload jsonb; before text; snap text;
  s1 uuid; s2 uuid; day2 uuid; item2 uuid; ghost uuid := gen_random_uuid(); mine_slug text; msg_hidden text; msg_missing text;
  user2_sql constant text := 'select md5(coalesce((select string_agg(to_jsonb(l)::text, '','' order by id) from set_logs l), '''')
    || coalesce((select string_agg(to_jsonb(i)::text, '','' order by id) from routine_items i), ''''))';
begin
  perform set_config('request.jwt.claim.sub', u1::text, false);
  assert (select count(*) > 0 and bool_and(published_at is not distinct from created_at) from exercises),
    'ejercicios propios: el catálogo existente quedó publicado';

  -- Create: the RPC forces source, author and unpublished, and cleans the fields.
  created := create_exercise(jsonb_build_object('name', '  Remo Zeta en máquina ', 'muscle_groups',
    jsonb_build_array(' espalda ', '  ', 'bíceps'), 'equipment', ' máquina ', 'default_load_type', 'band'));
  mine := created.id;
  -- It returns the stored row, so the app does not need a second read (which could fail after the create committed).
  assert (select to_jsonb(e) from exercises e where e.id = mine) = to_jsonb(created),
    'create_exercise: devuelve el ejercicio tal como quedó guardado';
  assert (select (name, muscle_groups, equipment, default_load_type, source, created_by, published_at, deleted_at)
                 is not distinct from ('Remo Zeta en máquina', array['espalda', 'bíceps'], 'máquina', 'band'::load_type,
                                       'user', u1, null::timestamptz, null::timestamptz)
          from exercises where id = mine), 'create_exercise: guarda el ejercicio del usuario, limpio y sin publicar';
  assert (select slug ~ '^remo-zeta-en-maquina-u-[0-9a-f]{8}$' from exercises where id = mine),
    'create_exercise: el slug sale del nombre, sin tildes, con un sufijo único';
  twin := (create_exercise(jsonb_build_object('name', 'Remo Zeta en máquina', 'equipment', '  '))).id;
  assert (select (muscle_groups, equipment, default_load_type) is not distinct from ('{}'::text[], null::text, 'kg'::load_type)
          from exercises where id = twin), 'create_exercise: sin grupos, sin equipamiento y con carga en kg por defecto';
  assert (select count(distinct slug) from exercises where id in (mine, twin)) = 2,
    'create_exercise: dos ejercicios con el mismo nombre tienen slugs distintos';
  assert exists (select 1 from search_exercises('remo zeta', 50) where id = mine), 'search_exercises: el autor encuentra su ejercicio';

  -- The author uses it in a routine.
  r := create_routine(jsonb_build_object('name', 'Con ejercicio propio', 'days', jsonb_build_array(
    jsonb_build_object('label', 'A', 'items', jsonb_build_array(jsonb_build_object('exercise_id', mine))))));
  assert (select (i.name, i.load_type) = ('Remo Zeta en máquina', 'band'::load_type)
          from routine_items i join routine_days d on d.id = i.day_id where d.routine_id = r),
    'create_routine: el autor usa su ejercicio sin publicar';

  -- Another user does not see it, cannot use it and cannot change it.
  perform set_config('request.jwt.claim.sub', u2::text, false);
  assert not exists (select 1 from search_exercises('remo zeta', 50) where id in (mine, twin)),
    'search_exercises: el usuario 2 encuentra un ejercicio ajeno sin publicar';
  assert (select count(*) from exercises where id in (mine, twin)) = 0, 'RLS: el usuario 2 lee un ejercicio ajeno sin publicar';
  select count(*) into n from routines;
  begin
    perform create_routine(jsonb_build_object('name', 'Ajena', 'days', jsonb_build_array(
      jsonb_build_object('label', 'A', 'items', jsonb_build_array(jsonb_build_object('exercise_id', mine))))));
    raise exception 'create_routine: el usuario 2 usó un ejercicio ajeno sin publicar';
  exception when not_null_violation then null;
  end;
  assert (select count(*) from routines) = n, 'create_routine: el alta rechazada no deja una rutina';
  update exercises set name = 'Ajeno' where id = mine;
  get diagnostics n = row_count;
  assert n = 0, 'RLS: el usuario 2 modificó un ejercicio ajeno';

  -- Foreign keys skip RLS: a hidden exercise cannot be referenced directly either, and it fails like a missing one.
  insert into sessions default values returning id into s2;
  select id into day2 from routine_days limit 1;
  select id into item2 from routine_items where kind = 'exercise' limit 1;
  assert s2 is not null and day2 is not null and item2 is not null, 'ejercicios propios: el usuario 2 tiene sesión, día e ítem';
  execute user2_sql into before;
  begin
    insert into set_logs (session_id, exercise_id, set_number) values (s2, mine, 1);
    raise exception 'set_logs: el usuario 2 registró una serie con un ejercicio ajeno sin publicar';
  exception when foreign_key_violation then msg_hidden := replace(sqlerrm, mine::text, '<id>');
  end;
  begin
    insert into set_logs (session_id, exercise_id, set_number) values (s2, ghost, 1);
    raise exception 'set_logs: registró una serie con un ejercicio inexistente';
  exception when foreign_key_violation then msg_missing := replace(sqlerrm, ghost::text, '<id>');
  end;
  assert msg_hidden = msg_missing, format('set_logs: un ejercicio oculto falla distinto que uno inexistente (%s / %s)', msg_hidden, msg_missing);
  begin
    insert into routine_items (day_id, position, kind, exercise_id, name) values (day2, 99, 'exercise', mine, 'Robado');
    raise exception 'routine_items: el usuario 2 agregó un ejercicio ajeno sin publicar';
  exception when foreign_key_violation then null;
  end;
  begin
    update routine_items set exercise_id = mine where id = item2;
    raise exception 'routine_items: el usuario 2 cambió un ítem a un ejercicio ajeno sin publicar';
  exception when foreign_key_violation then null;
  end;
  execute user2_sql into snap;
  assert snap = before, 'ejercicios propios: las referencias rechazadas no cambian series ni ítems';

  -- The author edits it freely, but cannot publish it, change its source or hand it to someone else.
  perform set_config('request.jwt.claim.sub', u1::text, false);
  assert (select name from exercises where id = mine) = 'Remo Zeta en máquina', 'RLS: el usuario 2 cambió el ejercicio ajeno';
  update exercises set name = 'Remo Zeta' where id = mine;
  get diagnostics n = row_count;
  assert n = 1 and (select name from exercises where id = mine) = 'Remo Zeta', 'el autor modifica su ejercicio sin publicar';
  insert into sessions default values returning id into s1;
  insert into set_logs (session_id, exercise_id, set_number) values (s1, mine, 1);
  assert exists (select 1 from set_logs where session_id = s1 and exercise_id = mine), 'set_logs: el autor registra su ejercicio sin publicar';
  select slug into mine_slug from exercises where id = mine;
  foreach stmt in array array[
    'update exercises set published_at = now() where id = $1',
    'update exercises set source = ''free-exercise-db'' where id = $1',
    'update exercises set created_by = $2 where id = $1',
    'update exercises set slug = ''fedb-x'' where id = $1'
  ] loop
    begin
      execute stmt using mine, u2;
      get diagnostics n = row_count;
      assert n = 0, format('RLS: el autor pudo ejecutar «%s»', stmt);
    exception when insufficient_privilege then null;
    end;
  end loop;
  assert (select (source, created_by, published_at, slug) is not distinct from ('user', u1, null::timestamptz, mine_slug)
          from exercises where id = mine), 'RLS: el autor publicó, traspasó o cambió el slug de su ejercicio';

  -- Direct inserts cannot skip the RPC's rules (a missing published_at takes the published default and is rejected), nor
  -- take a slug outside the user scheme (it could block a later catalog import). Each one breaks a single rule: the
  -- first insert keeps them all and goes through.
  insert into exercises (name, slug, source, created_by, published_at) values ('X', 'x-u-00000000', 'user', u1, null);
  foreach stmt in array array[
    'insert into exercises (name, slug, source, created_by, published_at) values (''X'', ''x-u-00000001'', ''free-exercise-db'', $1, null)',
    'insert into exercises (name, slug, source, created_by, published_at) values (''X'', ''x-u-00000002'', ''user'', $1, now())',
    'insert into exercises (name, slug, source, created_by, published_at) values (''X'', ''x-u-00000003'', ''user'', $2, null)',
    'insert into exercises (name, slug, source, created_by, deleted_at) values (''X'', ''x-u-00000004'', ''user'', $1, now())',
    'insert into exercises (name, slug, source, created_by) values (''X'', ''x-u-00000005'', ''user'', $1)',
    'insert into exercises (name, slug, source, created_by, published_at) values (''X'', ''fedb-x'', ''user'', $1, null)'
  ] loop
    begin
      execute stmt using u1, u2;
      raise exception 'RLS: el usuario insertó directo con «%»', stmt;
    exception when insufficient_privilege then null;
    end;
  end loop;

  -- Deleting is logical: a hard delete touches nothing.
  delete from exercises where id in (mine, twin);
  get diagnostics n = row_count;
  assert n = 0 and (select count(*) from exercises where id in (mine, twin)) = 2, 'RLS: el autor borró físicamente su ejercicio';
  update exercises set deleted_at = now() where id = twin;
  get diagnostics n = row_count;
  assert n = 1, 'el autor elimina (lógico) su ejercicio sin publicar';
  assert not exists (select 1 from search_exercises('remo zeta', 50) where id = twin), 'search_exercises: muestra un ejercicio eliminado';
  assert exists (select 1 from search_exercises('remo zeta', 50) where id = mine), 'search_exercises: ocultó un ejercicio no eliminado';
  assert (select count(*) from exercises where id = twin) = 1, 'un ejercicio eliminado se sigue leyendo por id (historial)';
  insert into set_logs (session_id, exercise_id, set_number) values (s1, twin, 1);
  assert exists (select 1 from set_logs where session_id = s1 and exercise_id = twin), 'set_logs: el autor registra su ejercicio eliminado';

  -- The admin publishes it: everyone sees it and the author can no longer change it.
  perform set_config('request.jwt.claim.sub', '', false);
  perform set_config('request.jwt.claims', '{"app_metadata":{"role":"admin"}}', false);
  update exercises set published_at = now() where id = mine;
  get diagnostics n = row_count;
  assert n = 1, 'el admin publica un ejercicio de usuario';
  perform set_config('request.jwt.claims', '', false);
  perform set_config('request.jwt.claim.sub', u2::text, false);
  assert exists (select 1 from search_exercises('remo zeta', 50) where id = mine), 'search_exercises: el usuario 2 no ve un ejercicio publicado';
  assert (select count(*) from exercises where id = twin) = 0, 'RLS: el usuario 2 lee un ejercicio ajeno sin publicar';
  perform set_config('request.jwt.claim.sub', u1::text, false);
  update exercises set name = 'Remo Zeta publicado' where id = mine;
  get diagnostics n = row_count;
  assert n = 0 and (select name from exercises where id = mine) = 'Remo Zeta', 'RLS: el autor modificó su ejercicio publicado';

  -- Rejected calls change nothing.
  execute exercises_sql into before;
  foreach payload in array array['{"name": "   "}', '{"name": null}', '{}']::jsonb[] loop
    begin
      perform create_exercise(payload);
      raise exception 'create_exercise: aceptó un nombre vacío: %', payload;
    exception when not_null_violation then null;
    end;
  end loop;
  perform set_config('request.jwt.claim.sub', '', false);
  begin
    perform create_exercise('{"name": "Fantasma"}');
    raise exception 'create_exercise: funcionó sin usuario';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', u1::text, false);
  execute exercises_sql into snap;
  assert snap = before, 'create_exercise: un alta rechazada no cambia los ejercicios';
  raise notice 'ejercicios propios: OK';
end $$;

-- Duplicar (#56): así se carga una rutina nueva del profe, así que la copia conserva profe, objetivo y notas, y el origen
-- tiene que ser una rutina propia sin eliminar.
do $$
declare
  u1 uuid := '11111111-1111-1111-1111-111111111111';
  src uuid; dup uuid;
begin
  insert into routines (name, trainer, goal, notes) values ('Origen 56', 'Profe Ana', 'Fuerza', 'Descanso 90 s') returning id into src;
  dup := duplicate_routine(src, 'Copia de Origen 56');
  assert (select (name, trainer, goal, notes, active, started_on, ended_on)
                 is not distinct from ('Copia de Origen 56', 'Profe Ana', 'Fuerza', 'Descanso 90 s', false, null::date, null::date)
          from routines where id = dup), 'duplicar: la copia conserva profe, objetivo y notas, y queda planificada';
  perform delete_routine(src);
  begin
    perform duplicate_routine(src, 'X');
    raise exception 'duplicar: copió una rutina eliminada';
  exception when no_data_found then null;
  end;
  begin
    perform duplicate_routine(gen_random_uuid(), 'X');
    raise exception 'duplicar: copió una rutina que no existe';
  exception when no_data_found then null;
  end;
  perform set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
  begin
    perform duplicate_routine(dup, 'X');
    raise exception 'duplicar: copió una rutina ajena';
  exception when no_data_found then null;
  end;
  perform set_config('request.jwt.claim.sub', '', false);
  begin
    perform duplicate_routine(dup, 'X');
    raise exception 'duplicar: funcionó sin usuario';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', u1::text, false);
  assert (select count(*) from routines where name = 'X') = 0, 'duplicar: un rechazo dejó una rutina a medias';
  raise notice 'duplicar con profe, objetivo y notas: OK';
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
  begin
    perform update_routine(gen_random_uuid(), '{}');
    raise exception 'anon: pudo llamar a update_routine';
  exception when insufficient_privilege then null;
  end;
  begin
    perform delete_routine(gen_random_uuid());
    raise exception 'anon: pudo llamar a delete_routine';
  exception when insufficient_privilege then null;
  end;
  begin
    perform restore_routine(gen_random_uuid());
    raise exception 'anon: pudo llamar a restore_routine';
  exception when insufficient_privilege then null;
  end;
  -- Without a grant, not just the function's own no-user check (which raises the same code).
  assert not has_function_privilege('anon', 'delete_routine(uuid)', 'execute'), 'anon: puede ejecutar delete_routine';
  assert not has_function_privilege('anon', 'restore_routine(uuid)', 'execute'), 'anon: puede ejecutar restore_routine';
  assert not has_function_privilege('anon', 'activate_routine(uuid, date)', 'execute'), 'anon: puede ejecutar activate_routine';
  assert not has_function_privilege('anon', 'create_exercise(jsonb)', 'execute'), 'anon: puede ejecutar create_exercise';
  assert not has_function_privilege('anon', 'duplicate_routine(uuid, text)', 'execute'), 'anon: puede ejecutar duplicate_routine';
  raise notice 'anon (keepalive): OK';
end $$;
