-- Builder functions (step 6): public.copy_mesocycle(), public.save_prescription()
-- and public.activate_mesocycle() (docs/superpowers/specs/2026-12-17-workout-builder-design.md,
-- docs/schema-v1.md D4, D5, §11).
-- Fixtures (supabase/seed.sql): t1 (self-linked trainer) with a1, a2; t2 with b1;
-- x former athlete of t1; u with no links.
--
-- Row ids are fixed: 00000000-0000-0000-0000-0000000008<kind><n>, where kind is
--   0 mesocycles · 1 training_days · 2 day_exercises · 3 exercise_prescriptions
--   4 prescribed_sets · c categories · e exercises.
-- Trees:
--   …0801 T1's template: Torso (2 exercises: one with weeks 1 and 4, one with
--         week 1) and a warm-up day (1 exercise, week 1). 2 days, 3 day
--         exercises, 4 prescriptions, 5 sets.
--   …0802 A1's active block (by T1): Torso with
--         …0824 (week 1: 2 sets), used to save new and existing versions;
--         …0825 (week 1: 1 set), used for "only this week";
--         …0826 (no version).
--   …0806 T2's template · …0807 B1's block (by T2), with …0827 (week 1).
-- Ids the functions return are kept in transaction-local settings (test.*).
-- 2026-11-02 and 2026-12-07 are Mondays; 2026-12-08 is a Tuesday.

begin;

select plan(86);

-- ---------------------------------------------------------------------------
-- Test helpers (as postgres; rolled back at the end). They run as the caller,
-- so they only see what RLS lets him see.
-- ---------------------------------------------------------------------------

-- Every child row of a mesocycle's tree, with its ownership columns.
create function tests.plan_rows(p_mesocycle_id uuid)
returns table (table_name text, id uuid, trainer_id uuid, athlete_id uuid, is_template boolean)
language sql
stable
set search_path = ''
as $$
  select 'training_days', d.id, d.trainer_id, d.athlete_id, d.is_template
  from public.training_days d
  where d.mesocycle_id = p_mesocycle_id
  union all
  select 'day_exercises', de.id, de.trainer_id, de.athlete_id, de.is_template
  from public.day_exercises de
  join public.training_days d on d.id = de.training_day_id
  where d.mesocycle_id = p_mesocycle_id
  union all
  select 'exercise_prescriptions', ep.id, ep.trainer_id, ep.athlete_id, ep.is_template
  from public.exercise_prescriptions ep
  join public.day_exercises de on de.id = ep.day_exercise_id
  join public.training_days d on d.id = de.training_day_id
  where d.mesocycle_id = p_mesocycle_id
  union all
  select 'prescribed_sets', ps.id, ps.trainer_id, ps.athlete_id, ps.is_template
  from public.prescribed_sets ps
  join public.exercise_prescriptions ep on ep.id = ps.exercise_prescription_id
  join public.day_exercises de on de.id = ep.day_exercise_id
  join public.training_days d on d.id = de.training_day_id
  where d.mesocycle_id = p_mesocycle_id;
$$;

-- The content of a mesocycle's tree, without ids: what a copy must keep.
create function tests.plan_content(p_mesocycle_id uuid)
returns table (
  day_name text, day_position smallint, day_kind text,
  exercise_position smallint, exercise_id uuid, exercise_notes text,
  from_week smallint, set_number smallint, target_reps_min smallint, target_reps_max smallint,
  is_per_side boolean, target_effort text, target_rir_min smallint, target_rir_max smallint,
  technique text, set_notes text
)
language sql
stable
set search_path = ''
as $$
  select d.name, d.position, d.kind,
         de.position, de.exercise_id, de.notes,
         ep.from_week, ps.set_number, ps.target_reps_min, ps.target_reps_max,
         ps.is_per_side, ps.target_effort, ps.target_rir_min, ps.target_rir_max,
         ps.technique, ps.notes
  from public.training_days d
  left join public.day_exercises de on de.training_day_id = d.id
  left join public.exercise_prescriptions ep on ep.day_exercise_id = de.id
  left join public.prescribed_sets ps on ps.exercise_prescription_id = ep.id
  where d.mesocycle_id = p_mesocycle_id;
$$;

-- The sets of the version that starts at a given week of a day exercise.
create function tests.week_sets(p_day_exercise_id uuid, p_from_week integer)
returns table (
  set_number smallint, target_reps_min smallint, target_reps_max smallint, is_per_side boolean,
  target_effort text, target_rir_min smallint, target_rir_max smallint, technique text,
  notes text
)
language sql
stable
set search_path = ''
as $$
  select ps.set_number, ps.target_reps_min, ps.target_reps_max, ps.is_per_side,
         ps.target_effort, ps.target_rir_min, ps.target_rir_max, ps.technique, ps.notes
  from public.prescribed_sets ps
  join public.exercise_prescriptions ep on ep.id = ps.exercise_prescription_id
  where ep.day_exercise_id = p_day_exercise_id
    and ep.from_week = p_from_week
  order by ps.set_number;
$$;

-- The from_week of every version of a day exercise, in order.
create function tests.versions(p_day_exercise_id uuid)
returns smallint[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(ep.from_week order by ep.from_week), '{}')
  from public.exercise_prescriptions ep
  where ep.day_exercise_id = p_day_exercise_id;
$$;

grant execute on function tests.plan_rows(uuid) to authenticated;
grant execute on function tests.plan_content(uuid) to authenticated;
grant execute on function tests.week_sets(uuid, integer) to authenticated;
grant execute on function tests.versions(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres; rolled back at the end)
-- ---------------------------------------------------------------------------

insert into public.movement_categories (id, trainer_id, name, position)
values ('00000000-0000-0000-0000-0000000008c1', tests.user_id('t1'), 'Empuje inclinado', 1);

insert into public.exercises (id, trainer_id, name, movement_category_id)
values
  ('00000000-0000-0000-0000-0000000008e1', tests.user_id('t1'), 'Press inclinado',
   '00000000-0000-0000-0000-0000000008c1'),
  ('00000000-0000-0000-0000-0000000008e3', tests.user_id('t1'), 'Remo con barra', null),
  ('00000000-0000-0000-0000-0000000008e2', tests.user_id('t2'), 'Dominadas', null);

insert into public.mesocycles (id, trainer_id, athlete_id, name, starts_on, status)
values
  ('00000000-0000-0000-0000-000000000801', tests.user_id('t1'), null,
   'Plantilla Torso/Pierna', null, 'draft'),
  ('00000000-0000-0000-0000-000000000802', tests.user_id('t1'), tests.user_id('a1'),
   'Bloque de A1', '2026-11-02', 'active'),
  ('00000000-0000-0000-0000-000000000806', tests.user_id('t2'), null,
   'Plantilla de T2', null, 'draft'),
  ('00000000-0000-0000-0000-000000000807', tests.user_id('t2'), tests.user_id('b1'),
   'Bloque de B1', '2026-11-02', 'active');

insert into public.training_days (id, trainer_id, athlete_id, mesocycle_id, name, position, kind)
values
  ('00000000-0000-0000-0000-000000000811', tests.user_id('t1'), null,
   '00000000-0000-0000-0000-000000000801', 'Torso', 1, 'training'),
  ('00000000-0000-0000-0000-000000000812', tests.user_id('t1'), null,
   '00000000-0000-0000-0000-000000000801', 'Movilidad', 0, 'warmup'),
  ('00000000-0000-0000-0000-000000000813', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000000802', 'Torso', 1, 'training'),
  ('00000000-0000-0000-0000-000000000817', tests.user_id('t2'), tests.user_id('b1'),
   '00000000-0000-0000-0000-000000000807', 'Cuerpo completo', 1, 'training');

insert into public.day_exercises (id, trainer_id, athlete_id, training_day_id, exercise_id, position, notes)
values
  ('00000000-0000-0000-0000-000000000821', tests.user_id('t1'), null,
   '00000000-0000-0000-0000-000000000811', '00000000-0000-0000-0000-0000000008e1', 1, 'Pausa abajo'),
  ('00000000-0000-0000-0000-000000000822', tests.user_id('t1'), null,
   '00000000-0000-0000-0000-000000000811', '00000000-0000-0000-0000-0000000008e3', 2, null),
  ('00000000-0000-0000-0000-000000000823', tests.user_id('t1'), null,
   '00000000-0000-0000-0000-000000000812', '00000000-0000-0000-0000-0000000008e3', 1, null),
  ('00000000-0000-0000-0000-000000000824', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000000813', '00000000-0000-0000-0000-0000000008e1', 1, 'Pausa abajo'),
  ('00000000-0000-0000-0000-000000000825', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000000813', '00000000-0000-0000-0000-0000000008e3', 2, null),
  ('00000000-0000-0000-0000-000000000826', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000000813', '00000000-0000-0000-0000-0000000008e1', 3, null),
  ('00000000-0000-0000-0000-000000000827', tests.user_id('t2'), tests.user_id('b1'),
   '00000000-0000-0000-0000-000000000817', '00000000-0000-0000-0000-0000000008e2', 1, null);

insert into public.exercise_prescriptions (id, trainer_id, athlete_id, day_exercise_id, from_week)
values
  ('00000000-0000-0000-0000-000000000831', tests.user_id('t1'), null,
   '00000000-0000-0000-0000-000000000821', 1),
  ('00000000-0000-0000-0000-000000000832', tests.user_id('t1'), null,
   '00000000-0000-0000-0000-000000000821', 4),
  ('00000000-0000-0000-0000-000000000833', tests.user_id('t1'), null,
   '00000000-0000-0000-0000-000000000822', 1),
  ('00000000-0000-0000-0000-000000000834', tests.user_id('t1'), null,
   '00000000-0000-0000-0000-000000000823', 1),
  ('00000000-0000-0000-0000-000000000835', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000000824', 1),
  ('00000000-0000-0000-0000-000000000836', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000000825', 1),
  ('00000000-0000-0000-0000-000000000837', tests.user_id('t2'), tests.user_id('b1'),
   '00000000-0000-0000-0000-000000000827', 1);

insert into public.prescribed_sets (
  id, trainer_id, athlete_id, exercise_prescription_id, set_number, target_reps_min,
  target_reps_max, is_per_side, target_effort, target_rir_min, target_rir_max, technique, notes
)
values
  ('00000000-0000-0000-0000-000000000841', tests.user_id('t1'), null,
   '00000000-0000-0000-0000-000000000831', 1, 5, 8, false, 'rir', 0, 1, null, null),
  ('00000000-0000-0000-0000-000000000842', tests.user_id('t1'), null,
   '00000000-0000-0000-0000-000000000831', 2, 8, 10, false, 'failure', null, null, 'partials',
   'Última serie'),
  ('00000000-0000-0000-0000-000000000843', tests.user_id('t1'), null,
   '00000000-0000-0000-0000-000000000832', 1, 6, 8, false, 'rir', 2, 3, null, null),
  ('00000000-0000-0000-0000-000000000844', tests.user_id('t1'), null,
   '00000000-0000-0000-0000-000000000833', 1, 20, 20, true, 'rir', 1, 1, 'myo_reps', null),
  ('00000000-0000-0000-0000-000000000845', tests.user_id('t1'), null,
   '00000000-0000-0000-0000-000000000834', 1, 10, 10, false, null, null, null, null, null),
  ('00000000-0000-0000-0000-000000000846', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000000835', 1, 5, 8, false, 'rir', 0, 1, null, null),
  ('00000000-0000-0000-0000-000000000847', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000000835', 2, 8, 10, false, 'failure', null, null, 'partials', null),
  ('00000000-0000-0000-0000-000000000848', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000000836', 1, 20, 20, true, 'rir', 1, 1, 'myo_reps', 'Lento'),
  ('00000000-0000-0000-0000-000000000849', tests.user_id('t2'), tests.user_id('b1'),
   '00000000-0000-0000-0000-000000000837', 1, 8, 10, false, 'rir', 0, 1, null, null);

-- ---------------------------------------------------------------------------
-- The functions themselves
-- ---------------------------------------------------------------------------

select has_function(
  'public', 'copy_mesocycle', array['uuid', 'uuid', 'text', 'date'],
  'public.copy_mesocycle(uuid, uuid, text, date) exists'
);

select function_returns(
  'public', 'copy_mesocycle', array['uuid', 'uuid', 'text', 'date'], 'uuid',
  'copy_mesocycle() returns a uuid (the new mesocycle''s id)'
);

select has_function(
  'public', 'save_prescription', array['uuid', 'smallint', 'jsonb', 'boolean'],
  'public.save_prescription(uuid, smallint, jsonb, boolean) exists'
);

select function_returns(
  'public', 'save_prescription', array['uuid', 'smallint', 'jsonb', 'boolean'], 'uuid',
  'save_prescription() returns a uuid (the version''s id)'
);

select has_function(
  'public', 'activate_mesocycle', array['uuid'],
  'public.activate_mesocycle(uuid) exists'
);

select function_returns(
  'public', 'activate_mesocycle', array['uuid'], 'void',
  'activate_mesocycle() returns void'
);

select is_empty(
  $$ select p.oid::regprocedure::text
     from pg_catalog.pg_proc p
     where p.oid in (
         'public.copy_mesocycle(uuid, uuid, text, date)'::regprocedure,
         'public.save_prescription(uuid, smallint, jsonb, boolean)'::regprocedure,
         'public.activate_mesocycle(uuid)'::regprocedure
       )
       and (
         p.prosecdef
         or p.prolang <> (select l.oid from pg_catalog.pg_language l where l.lanname = 'plpgsql')
       ) $$,
  'the three functions are plpgsql and security invoker'
);

select is_empty(
  $$ select p.oid::regprocedure::text
     from pg_catalog.pg_proc p
     where p.oid in (
         'public.copy_mesocycle(uuid, uuid, text, date)'::regprocedure,
         'public.save_prescription(uuid, smallint, jsonb, boolean)'::regprocedure,
         'public.activate_mesocycle(uuid)'::regprocedure
       )
       and not coalesce(p.proconfig, '{}') @> array['search_path=""'] $$,
  'the three functions set search_path to empty'
);

select is_empty(
  $$ select p.oid::regprocedure::text
     from pg_catalog.pg_proc p
     where p.oid in (
         'public.copy_mesocycle(uuid, uuid, text, date)'::regprocedure,
         'public.save_prescription(uuid, smallint, jsonb, boolean)'::regprocedure,
         'public.activate_mesocycle(uuid)'::regprocedure
       )
       and pg_catalog.obj_description(p.oid, 'pg_proc') is null $$,
  'the three functions have a comment'
);

select ok(
  not has_function_privilege('anon', 'public.copy_mesocycle(uuid, uuid, text, date)', 'execute')
  and not has_function_privilege('anon', 'public.save_prescription(uuid, smallint, jsonb, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.activate_mesocycle(uuid)', 'execute'),
  'anon cannot execute any of the three functions'
);

select ok(
  has_function_privilege('authenticated', 'public.copy_mesocycle(uuid, uuid, text, date)', 'execute')
  and has_function_privilege('authenticated', 'public.save_prescription(uuid, smallint, jsonb, boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.activate_mesocycle(uuid)', 'execute'),
  'authenticated can execute the three functions'
);

-- grantee 0 is PUBLIC.
select is_empty(
  $$ select p.oid::regprocedure::text
     from pg_catalog.pg_proc p
     where p.oid in (
         'public.copy_mesocycle(uuid, uuid, text, date)'::regprocedure,
         'public.save_prescription(uuid, smallint, jsonb, boolean)'::regprocedure,
         'public.activate_mesocycle(uuid)'::regprocedure
       )
       and exists (
         select 1
         from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
         where a.grantee = 0
       ) $$,
  'none of the three functions is executable by PUBLIC'
);

-- ---------------------------------------------------------------------------
-- copy_mesocycle: template → A1
-- ---------------------------------------------------------------------------

select tests.authenticate_as(tests.user_id('t1'));

select lives_ok(
  $$ select set_config('test.copy_a1', public.copy_mesocycle(
       '00000000-0000-0000-0000-000000000801', tests.user_id('a1'), 'Bloque 2', '2026-12-07'
     )::text, true) $$,
  'T1 can copy his template to A1'
);

select results_eq(
  $$ select trainer_id, athlete_id, is_template, name, starts_on, status, copied_from_id
     from public.mesocycles where id = current_setting('test.copy_a1')::uuid $$,
  $$ values (tests.user_id('t1'), tests.user_id('a1'), false, 'Bloque 2'::text,
             '2026-12-07'::date, 'draft'::text, '00000000-0000-0000-0000-000000000801'::uuid) $$,
  'the copy is A1''s draft mesocycle, starting on the given Monday, copied from the template'
);

select results_eq(
  $$ select table_name, count(*) from tests.plan_rows(current_setting('test.copy_a1')::uuid)
     group by table_name order by table_name $$,
  $$ values ('day_exercises'::text, 3::bigint), ('exercise_prescriptions', 4),
            ('prescribed_sets', 5), ('training_days', 2) $$,
  'the copy has as many rows per table as the template'
);

select bag_eq(
  $$ select * from tests.plan_content(current_setting('test.copy_a1')::uuid) $$,
  $$ select * from tests.plan_content('00000000-0000-0000-0000-000000000801') $$,
  'the copy keeps every day, exercise, version and set column of the template'
);

select results_eq(
  $$ select distinct trainer_id, athlete_id, is_template
     from tests.plan_rows(current_setting('test.copy_a1')::uuid) $$,
  $$ values (tests.user_id('t1'), tests.user_id('a1'), false) $$,
  'every row of the copy belongs to T1 and A1'
);

select is_empty(
  $$ select id from tests.plan_rows(current_setting('test.copy_a1')::uuid)
     intersect
     select id from tests.plan_rows('00000000-0000-0000-0000-000000000801') $$,
  'every row of the copy has a new id'
);

select results_eq(
  $$ select count(*) from tests.plan_rows('00000000-0000-0000-0000-000000000801') $$,
  $$ values (14::bigint) $$,
  'the template keeps its rows'
);

-- ---------------------------------------------------------------------------
-- copy_mesocycle: A1's block → his next block (no name, no start date yet)
-- ---------------------------------------------------------------------------

select lives_ok(
  $$ select set_config('test.copy_next', public.copy_mesocycle(
       '00000000-0000-0000-0000-000000000802', tests.user_id('a1'), null, null
     )::text, true) $$,
  'T1 can copy A1''s block to A1''s next block'
);

select results_eq(
  $$ select trainer_id, athlete_id, is_template, name, starts_on, status, copied_from_id
     from public.mesocycles where id = current_setting('test.copy_next')::uuid $$,
  $$ values (tests.user_id('t1'), tests.user_id('a1'), false, 'Bloque de A1'::text,
             null::date, 'draft'::text, '00000000-0000-0000-0000-000000000802'::uuid) $$,
  'the next block is a draft with the source''s name (none given) and no start date'
);

select bag_eq(
  $$ select * from tests.plan_content(current_setting('test.copy_next')::uuid) $$,
  $$ select * from tests.plan_content('00000000-0000-0000-0000-000000000802') $$,
  'the next block keeps every day, exercise (also one with no version), version and set'
);

select results_eq(
  $$ select table_name, count(*) from tests.plan_rows(current_setting('test.copy_next')::uuid)
     group by table_name order by table_name $$,
  $$ select table_name, count(*) from tests.plan_rows('00000000-0000-0000-0000-000000000802')
     group by table_name order by table_name $$,
  'the next block has as many rows per table as the source'
);

select results_eq(
  $$ select status from public.mesocycles where id = '00000000-0000-0000-0000-000000000802' $$,
  $$ values ('active'::text) $$,
  'the source block stays active'
);

-- ---------------------------------------------------------------------------
-- copy_mesocycle: A1's block → a new template ("save as template")
-- ---------------------------------------------------------------------------

select lives_ok(
  $$ select set_config('test.copy_tpl', public.copy_mesocycle(
       '00000000-0000-0000-0000-000000000802', null, 'Plantilla desde A1', null
     )::text, true) $$,
  'T1 can save A1''s block as a template'
);

select results_eq(
  $$ select trainer_id, athlete_id, is_template, name, starts_on, status, copied_from_id
     from public.mesocycles where id = current_setting('test.copy_tpl')::uuid $$,
  $$ values (tests.user_id('t1'), null::uuid, true, 'Plantilla desde A1'::text,
             null::date, 'draft'::text, '00000000-0000-0000-0000-000000000802'::uuid) $$,
  'the new template has no athlete and no start date, and keeps its lineage'
);

select results_eq(
  $$ select distinct trainer_id, athlete_id, is_template
     from tests.plan_rows(current_setting('test.copy_tpl')::uuid) $$,
  $$ values (tests.user_id('t1'), null::uuid, true) $$,
  'every row of the new template is a template row of T1'
);

select bag_eq(
  $$ select * from tests.plan_content(current_setting('test.copy_tpl')::uuid) $$,
  $$ select * from tests.plan_content('00000000-0000-0000-0000-000000000802') $$,
  'the new template keeps every day, exercise, version and set'
);

-- ---------------------------------------------------------------------------
-- copy_mesocycle: refusals
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ select public.copy_mesocycle(
       '00000000-0000-0000-0000-000000000806', tests.user_id('a1'), 'Robada', null) $$,
  'P0001', 'not_found',
  'T1 cannot copy T2''s template: not_found'
);

select throws_ok(
  $$ select public.copy_mesocycle(
       '00000000-0000-0000-0000-000000000807', null, 'Robada', null) $$,
  'P0001', 'not_found',
  'T1 cannot copy B1''s block (T2''s): not_found'
);

select throws_ok(
  $$ select public.copy_mesocycle(gen_random_uuid(), tests.user_id('a1'), 'Nada', null) $$,
  'P0001', 'not_found',
  'an unknown source gives not_found'
);

select throws_ok(
  $$ select public.copy_mesocycle(
       '00000000-0000-0000-0000-000000000801', tests.user_id('b1'), 'Intruso', null) $$,
  '42501', 'new row violates row-level security policy for table "mesocycles"',
  'T1 cannot copy his template to B1, who is not his athlete (RLS)'
);

select throws_ok(
  $$ select public.copy_mesocycle(
       '00000000-0000-0000-0000-000000000801', tests.user_id('x'), 'Vuelta', null) $$,
  '42501', 'new row violates row-level security policy for table "mesocycles"',
  'T1 cannot copy his template to X, whose link ended (RLS)'
);

select throws_ok(
  $$ select public.copy_mesocycle(
       '00000000-0000-0000-0000-000000000802', null, 'Plantilla', '2026-12-07') $$,
  'P0001', 'invalid_request',
  'a copy to a template with a start date gives invalid_request'
);

select throws_ok(
  $$ select public.copy_mesocycle(
       '00000000-0000-0000-0000-000000000801', tests.user_id('a1'), 'Bloque', '2026-12-08') $$,
  'P0001', 'invalid_request',
  'a copy to an athlete starting on a Tuesday gives invalid_request'
);

select throws_ok(
  $$ select public.copy_mesocycle(null, tests.user_id('a1'), 'Bloque', null) $$,
  'P0001', 'invalid_request',
  'a copy with no source gives invalid_request'
);

select results_eq(
  $$ select count(*) from public.mesocycles where copied_from_id is not null $$,
  $$ values (3::bigint) $$,
  'the refused copies left no mesocycle behind'
);

-- ---------------------------------------------------------------------------
-- save_prescription
-- ---------------------------------------------------------------------------

-- A new version (week 3) of an exercise that has week 1.
select lives_ok(
  $$ select set_config('test.w3', public.save_prescription(
       '00000000-0000-0000-0000-000000000824', 3::smallint,
       '[{"target_reps_min": 6, "target_reps_max": 8, "target_effort": "rir",
          "target_rir_min": 1, "target_rir_max": 2},
         {"target_reps_min": 6, "target_reps_max": 8, "is_per_side": false,
          "target_effort": "rir", "target_rir_min": 0, "target_rir_max": 1,
          "technique": "rest_pause", "notes": "Descanso 15 s"},
         {"target_reps_min": 10, "target_reps_max": 12, "is_per_side": true,
          "target_effort": "failure", "target_rir_min": null, "target_rir_max": null,
          "technique": null, "notes": null}]'::jsonb,
       false)::text, true) $$,
  'T1 can save a new week-3 version of A1''s exercise'
);

select results_eq(
  $$ select tests.versions('00000000-0000-0000-0000-000000000824') $$,
  $$ values ('{1,3}'::smallint[]) $$,
  'the exercise now has versions 1 and 3'
);

select results_eq(
  $$ select id from public.exercise_prescriptions
     where day_exercise_id = '00000000-0000-0000-0000-000000000824' and from_week = 3 $$,
  $$ values (current_setting('test.w3')::uuid) $$,
  'save_prescription returns the id of the week-3 version'
);

select results_eq(
  $$ select * from tests.week_sets('00000000-0000-0000-0000-000000000824', 3) $$,
  $$ values
       (1::smallint, 6::smallint, 8::smallint, false, 'rir'::text, 1::smallint, 2::smallint,
        null::text, null::text),
       (2::smallint, 6::smallint, 8::smallint, false, 'rir'::text, 0::smallint, 1::smallint,
        'rest_pause'::text, 'Descanso 15 s'::text),
       (3::smallint, 10::smallint, 12::smallint, true, 'failure'::text, null::smallint,
        null::smallint, null::text, null::text) $$,
  'week 3 has the sent sets, numbered from 1 in array order'
);

select results_eq(
  $$ select * from tests.week_sets('00000000-0000-0000-0000-000000000824', 1) $$,
  $$ values
       (1::smallint, 5::smallint, 8::smallint, false, 'rir'::text, 0::smallint, 1::smallint,
        null::text, null::text),
       (2::smallint, 8::smallint, 10::smallint, false, 'failure'::text, null::smallint,
        null::smallint, 'partials'::text, null::text) $$,
  'week 1 is untouched'
);

select results_eq(
  $$ select trainer_id, athlete_id from public.exercise_prescriptions
     where id = current_setting('test.w3')::uuid
     union
     select ps.trainer_id, ps.athlete_id from public.prescribed_sets ps
     where ps.exercise_prescription_id = current_setting('test.w3')::uuid $$,
  $$ values (tests.user_id('t1'), tests.user_id('a1')) $$,
  'the new version and its sets belong to T1 and A1'
);

-- The existing week 3, saved again: its sets are replaced.
select lives_ok(
  $$ select set_config('test.w3_again', public.save_prescription(
       '00000000-0000-0000-0000-000000000824', 3::smallint,
       '[{"target_reps_min": 4, "target_reps_max": 6, "target_effort": "rir",
          "target_rir_min": 2, "target_rir_max": 3}]'::jsonb,
       false)::text, true) $$,
  'T1 can save the existing week-3 version again'
);

select is(
  current_setting('test.w3_again')::uuid,
  current_setting('test.w3')::uuid,
  'saving an existing week keeps its version'
);

select results_eq(
  $$ select * from tests.week_sets('00000000-0000-0000-0000-000000000824', 3) $$,
  $$ values (1::smallint, 4::smallint, 6::smallint, false, 'rir'::text, 2::smallint,
             3::smallint, null::text, null::text) $$,
  'the sets of week 3 are replaced'
);

-- Only this week, on an existing week whose next week has no version: the next
-- week gets the sets week 3 had before this save.
select lives_ok(
  $$ select public.save_prescription(
       '00000000-0000-0000-0000-000000000824', 3::smallint,
       '[{"target_reps_min": 12, "target_reps_max": 15, "target_effort": "rir",
          "target_rir_min": 3, "target_rir_max": 4}]'::jsonb,
       true) $$,
  'T1 can save week 3 for only this week'
);

select results_eq(
  $$ select tests.versions('00000000-0000-0000-0000-000000000824') $$,
  $$ values ('{1,3,4}'::smallint[]) $$,
  'week 4 got a version'
);

select results_eq(
  $$ select * from tests.week_sets('00000000-0000-0000-0000-000000000824', 4) $$,
  $$ values (1::smallint, 4::smallint, 6::smallint, false, 'rir'::text, 2::smallint,
             3::smallint, null::text, null::text) $$,
  'week 4 has the sets week 3 had before the change'
);

select results_eq(
  $$ select * from tests.week_sets('00000000-0000-0000-0000-000000000824', 3) $$,
  $$ values (1::smallint, 12::smallint, 15::smallint, false, 'rir'::text, 3::smallint,
             4::smallint, null::text, null::text) $$,
  'week 3 has the new sets'
);

-- Only this week at week 2 of an exercise with week 1 only.
select lives_ok(
  $$ select public.save_prescription(
       '00000000-0000-0000-0000-000000000825', 2::smallint,
       '[{"target_reps_min": 15, "target_reps_max": 15, "is_per_side": true}]'::jsonb,
       true) $$,
  'T1 can save week 2 for only this week (deload)'
);

select results_eq(
  $$ select tests.versions('00000000-0000-0000-0000-000000000825') $$,
  $$ values ('{1,2,3}'::smallint[]) $$,
  'the exercise now has versions 1, 2 and 3'
);

select results_eq(
  $$ select * from tests.week_sets('00000000-0000-0000-0000-000000000825', 2) $$,
  $$ values (1::smallint, 15::smallint, 15::smallint, true, null::text, null::smallint,
             null::smallint, null::text, null::text) $$,
  'week 2 has the sent set'
);

select results_eq(
  $$ select * from tests.week_sets('00000000-0000-0000-0000-000000000825', 3) $$,
  $$ select * from tests.week_sets('00000000-0000-0000-0000-000000000825', 1) $$,
  'week 3 restores the week-1 sets'
);

select results_eq(
  $$ select * from tests.week_sets('00000000-0000-0000-0000-000000000825', 1) $$,
  $$ values (1::smallint, 20::smallint, 20::smallint, true, 'rir'::text, 1::smallint,
             1::smallint, 'myo_reps'::text, 'Lento'::text) $$,
  'week 1 is untouched'
);

-- Only this week again at week 2: week 3 already has a version, left untouched.
select set_config(
  'test.w3_restored',
  (select id::text from public.exercise_prescriptions
   where day_exercise_id = '00000000-0000-0000-0000-000000000825' and from_week = 3),
  true
);

select lives_ok(
  $$ select public.save_prescription(
       '00000000-0000-0000-0000-000000000825', 2::smallint,
       '[{"target_reps_min": 12, "target_reps_max": 12, "is_per_side": true},
         {"target_reps_min": 12, "target_reps_max": 12, "is_per_side": true}]'::jsonb,
       true) $$,
  'T1 can save week 2 for only this week again'
);

select results_eq(
  $$ select tests.versions('00000000-0000-0000-0000-000000000825') $$,
  $$ values ('{1,2,3}'::smallint[]) $$,
  'no version was added'
);

select results_eq(
  $$ select id from public.exercise_prescriptions
     where day_exercise_id = '00000000-0000-0000-0000-000000000825' and from_week = 3 $$,
  $$ values (current_setting('test.w3_restored')::uuid) $$,
  'week 3 keeps its version'
);

select results_eq(
  $$ select * from tests.week_sets('00000000-0000-0000-0000-000000000825', 3) $$,
  $$ values (1::smallint, 20::smallint, 20::smallint, true, 'rir'::text, 1::smallint,
             1::smallint, 'myo_reps'::text, 'Lento'::text) $$,
  'week 3 keeps its sets'
);

select results_eq(
  $$ select count(*) from tests.week_sets('00000000-0000-0000-0000-000000000825', 2) $$,
  $$ values (2::bigint) $$,
  'week 2 has the two new sets'
);

-- A day exercise with no version yet.
select throws_ok(
  $$ select public.save_prescription(
       '00000000-0000-0000-0000-000000000826', 1::smallint,
       '[{"target_reps_min": 8, "target_reps_max": 8}]'::jsonb, true) $$,
  'P0001', 'invalid_request',
  'only this week with no earlier version to restore gives invalid_request'
);

select lives_ok(
  $$ select public.save_prescription(
       '00000000-0000-0000-0000-000000000826', 1::smallint,
       '[{"target_reps_min": 8, "target_reps_max": 8}]'::jsonb, false) $$,
  'T1 can save the first version of an exercise that has none'
);

select results_eq(
  $$ select tests.versions('00000000-0000-0000-0000-000000000826') $$,
  $$ values ('{1}'::smallint[]) $$,
  'the exercise now has a week-1 version'
);

-- Invalid sets: the table checks reject them, and nothing is written.
select throws_ok(
  $$ select public.save_prescription(
       '00000000-0000-0000-0000-000000000824', 3::smallint,
       '[{"target_reps_min": 8, "target_reps_max": 8},
         {"target_reps_min": 10, "target_reps_max": 8}]'::jsonb, true) $$,
  '23514',
  'new row for relation "prescribed_sets" violates check constraint "prescribed_sets_target_reps_check"',
  'a set with min reps above max reps is rejected by the check'
);

select results_eq(
  $$ select * from tests.week_sets('00000000-0000-0000-0000-000000000824', 3) $$,
  $$ values (1::smallint, 12::smallint, 15::smallint, false, 'rir'::text, 3::smallint,
             4::smallint, null::text, null::text) $$,
  'and week 3 keeps its sets'
);

select throws_ok(
  $$ select public.save_prescription(
       '00000000-0000-0000-0000-000000000824', 6::smallint,
       '[{"target_reps_min": 8, "target_reps_max": 10, "technique": "partials"}]'::jsonb,
       true) $$,
  '23514',
  'new row for relation "prescribed_sets" violates check constraint "prescribed_sets_technique_needs_effort_check"',
  'a technique on a set with no effort is rejected by the check'
);

select results_eq(
  $$ select tests.versions('00000000-0000-0000-0000-000000000824') $$,
  $$ values ('{1,3,4}'::smallint[]) $$,
  'and no version was added (neither week 6 nor week 7)'
);

-- Malformed requests.
select throws_ok(
  $$ select public.save_prescription(
       '00000000-0000-0000-0000-000000000824', 0::smallint,
       '[{"target_reps_min": 8, "target_reps_max": 8}]'::jsonb, false) $$,
  'P0001', 'invalid_request',
  'week 0 gives invalid_request'
);

select throws_ok(
  $$ select public.save_prescription(
       '00000000-0000-0000-0000-000000000824', 2::smallint, '[]'::jsonb, false) $$,
  'P0001', 'invalid_request',
  'an empty set list gives invalid_request'
);

select throws_ok(
  $$ select public.save_prescription(
       '00000000-0000-0000-0000-000000000824', 2::smallint,
       '{"target_reps_min": 8, "target_reps_max": 8}'::jsonb, false) $$,
  'P0001', 'invalid_request',
  'sets that are not an array give invalid_request'
);

select throws_ok(
  $$ select public.save_prescription(
       '00000000-0000-0000-0000-000000000824', 2::smallint, '[8, 10]'::jsonb, false) $$,
  'P0001', 'invalid_request',
  'sets that are not objects give invalid_request'
);

select throws_ok(
  $$ select public.save_prescription(
       '00000000-0000-0000-0000-000000000824', 2::smallint,
       '[{"target_reps_min": 8, "target_reps_max": 8}]'::jsonb, null) $$,
  'P0001', 'invalid_request',
  'a null only_this_week gives invalid_request'
);

select throws_ok(
  $$ select public.save_prescription(
       '00000000-0000-0000-0000-000000000827', 2::smallint,
       '[{"target_reps_min": 8, "target_reps_max": 8}]'::jsonb, false) $$,
  'P0001', 'not_found',
  'T1 cannot save a prescription of B1''s exercise (T2''s): not_found'
);

-- ---------------------------------------------------------------------------
-- activate_mesocycle
-- ---------------------------------------------------------------------------

select lives_ok(
  $$ select public.activate_mesocycle(current_setting('test.copy_a1')::uuid) $$,
  'T1 can activate A1''s next block'
);

select results_eq(
  $$ select id, status from public.mesocycles
     where id in ('00000000-0000-0000-0000-000000000802', current_setting('test.copy_a1')::uuid)
     order by status $$,
  $$ values (current_setting('test.copy_a1')::uuid, 'active'::text),
            ('00000000-0000-0000-0000-000000000802'::uuid, 'archived'::text) $$,
  'the new block is active and the previous one archived'
);

select lives_ok(
  $$ select public.activate_mesocycle(current_setting('test.copy_a1')::uuid) $$,
  'activating the active block again is a no-op'
);

select results_eq(
  $$ select count(*) from public.mesocycles
     where athlete_id = tests.user_id('a1') and status = 'active' $$,
  $$ values (1::bigint) $$,
  'A1 still has exactly one active block'
);

select throws_ok(
  $$ select public.activate_mesocycle('00000000-0000-0000-0000-000000000801') $$,
  'P0001', 'invalid_request',
  'activating a template gives invalid_request'
);

select throws_ok(
  $$ select public.activate_mesocycle(current_setting('test.copy_next')::uuid) $$,
  'P0001', 'invalid_request',
  'activating an athlete block with no start date gives invalid_request'
);

select results_eq(
  $$ select status from public.mesocycles where id = current_setting('test.copy_a1')::uuid $$,
  $$ values ('active'::text) $$,
  'a refused activation leaves the active block as it was'
);

select throws_ok(
  $$ select public.activate_mesocycle('00000000-0000-0000-0000-000000000807') $$,
  'P0001', 'not_found',
  'T1 cannot activate B1''s block (T2''s): not_found'
);

-- ---------------------------------------------------------------------------
-- An athlete cannot use them
-- ---------------------------------------------------------------------------

select tests.authenticate_as(tests.user_id('a1'));

select throws_ok(
  $$ select public.copy_mesocycle(current_setting('test.copy_a1')::uuid, tests.user_id('a1'), 'Mío', null) $$,
  'P0001', 'not_found',
  'A1 cannot copy his own block'
);

select throws_ok(
  $$ select public.save_prescription(
       '00000000-0000-0000-0000-000000000824', 2::smallint,
       '[{"target_reps_min": 8, "target_reps_max": 8}]'::jsonb, false) $$,
  'P0001', 'not_found',
  'A1 cannot save a prescription of his own exercise'
);

select throws_ok(
  $$ select public.activate_mesocycle('00000000-0000-0000-0000-000000000802') $$,
  'P0001', 'not_found',
  'A1 cannot activate his own old block'
);

select results_eq(
  $$ select count(*) from public.mesocycles where athlete_id = tests.user_id('a1') $$,
  $$ values (3::bigint) $$,
  'A1 sees his three blocks, nothing more was written'
);

-- U, with no links and no trainers row.
select tests.authenticate_as(tests.user_id('u'));

select throws_ok(
  $$ select public.copy_mesocycle('00000000-0000-0000-0000-000000000801', null, 'Mía', null) $$,
  'P0001', 'not_found',
  'U cannot copy T1''s template'
);

select tests.clear_authentication();

select * from finish();

rollback;
