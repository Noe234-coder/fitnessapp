-- Meal builder (step 7): no typed meal targets, swap factor ranges, and
-- public.copy_meal_plan(), public.activate_meal_plan() and
-- public.duplicate_meal_option()
-- (docs/superpowers/specs/2026-12-17-meal-builder-design.md, docs/schema-v1.md
-- D9, D10).
-- Fixtures (supabase/seed.sql): t1 (self-linked trainer) with a1, a2; t2 with b1;
-- x former athlete of t1; u with no links.
--
-- Row ids are fixed: 00000000-0000-0000-0000-0000000010<kind><n>, where kind is
--   0 meal_plans · 1 meals · 2 meal_options · 3 meal_option_items · f foods.
-- Trees:
--   …1001 A1's active plan (by T1): Desayuno (all) with options …1021 and
--         …1022, both at position 0 (…1021 created first: option 1);
--         Intraentreno (training) with …1023. 2 meals, 3 options, 4 items
--         (a unit item, and an archived food).
--   …1002 A1's draft plan (by T1), empty.
--   …1003 B1's active plan (by T2), with …1013 / …1024 / …1035.
-- Ids the functions return are kept in transaction-local settings (test.*).

begin;

select plan(63);

-- ---------------------------------------------------------------------------
-- Test helpers (as postgres; rolled back at the end). They run as the caller.
-- ---------------------------------------------------------------------------

-- Every child row of a meal plan's tree, with its ownership columns.
create function tests.meal_plan_rows(p_meal_plan_id uuid)
returns table (table_name text, id uuid, trainer_id uuid, athlete_id uuid)
language sql
stable
set search_path = ''
as $$
  select 'meals', m.id, m.trainer_id, m.athlete_id
  from public.meals m
  where m.meal_plan_id = p_meal_plan_id
  union all
  select 'meal_options', o.id, o.trainer_id, o.athlete_id
  from public.meal_options o
  join public.meals m on m.id = o.meal_id
  where m.meal_plan_id = p_meal_plan_id
  union all
  select 'meal_option_items', i.id, i.trainer_id, i.athlete_id
  from public.meal_option_items i
  join public.meal_options o on o.id = i.meal_option_id
  join public.meals m on m.id = o.meal_id
  where m.meal_plan_id = p_meal_plan_id;
$$;

-- The content of a meal plan's tree, without ids: what a copy must keep.
-- Positions are compared as display ranks (position, created_at, id): a copy
-- rewrites them as 0, 1, 2… in that order.
create function tests.meal_plan_content(p_meal_plan_id uuid)
returns table (
  meal_name text, meal_rank bigint, day_type text, meal_notes text,
  option_rank bigint, option_label text, option_notes text,
  food_id uuid, item_rank bigint, amount numeric, amount_unit text
)
language sql
stable
set search_path = ''
as $$
  with m as (
    select m.*, row_number() over (order by m.position, m.created_at, m.id) as rank
    from public.meals m
    where m.meal_plan_id = p_meal_plan_id
  ),
  o as (
    select o.*, row_number() over (partition by o.meal_id order by o.position, o.created_at, o.id) as rank
    from public.meal_options o
    where o.meal_id in (select m.id from m)
  ),
  i as (
    select i.*, row_number() over (partition by i.meal_option_id order by i.position, i.created_at, i.id) as rank
    from public.meal_option_items i
    where i.meal_option_id in (select o.id from o)
  )
  select m.name, m.rank, m.day_type, m.notes,
         o.rank, o.label, o.notes,
         i.food_id, i.rank, i.amount, i.amount_unit
  from m
  left join o on o.meal_id = m.id
  left join i on i.meal_option_id = o.id;
$$;

-- The items of one option, without ids, with their rank in display order.
create function tests.option_items(p_meal_option_id uuid)
returns table (food_id uuid, item_rank bigint, amount numeric, amount_unit text)
language sql
stable
set search_path = ''
as $$
  select i.food_id, row_number() over (order by i.position, i.created_at, i.id) - 1,
         i.amount, i.amount_unit
  from public.meal_option_items i
  where i.meal_option_id = p_meal_option_id;
$$;

grant execute on function tests.meal_plan_rows(uuid) to authenticated;
grant execute on function tests.meal_plan_content(uuid) to authenticated;
grant execute on function tests.option_items(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres; rolled back at the end)
-- ---------------------------------------------------------------------------

insert into public.foods (id, trainer_id, name, protein_g, carbs_g, fat_g, unit_name, unit_grams, archived_at)
values
  ('00000000-0000-0000-0000-0000000010f1', tests.user_id('t1'), 'Copos de avena', 13.5, 58.7, 7, null, null, null),
  ('00000000-0000-0000-0000-0000000010f2', tests.user_id('t1'), 'Huevo L', 12.5, 0.7, 9.5, 'huevo L', 60, null),
  ('00000000-0000-0000-0000-0000000010f3', tests.user_id('t1'), 'Arroz antiguo', 7, 78, 0.6, null, null, '2026-12-01'),
  ('00000000-0000-0000-0000-0000000010f4', tests.user_id('t1'), 'Plátano', 1.2, 20, 0.3, null, null, null),
  ('00000000-0000-0000-0000-0000000010f5', tests.user_id('t2'), 'Pan de T2', 9, 49, 3, null, null, null);

insert into public.meal_plans (id, trainer_id, athlete_id, name, status, guidelines)
values
  ('00000000-0000-0000-0000-000000001001', tests.user_id('t1'), tests.user_id('a1'),
   'Volumen', 'active', 'Beber 3 l de agua al día.'),
  ('00000000-0000-0000-0000-000000001002', tests.user_id('t1'), tests.user_id('a1'),
   'Definición', 'draft', null),
  ('00000000-0000-0000-0000-000000001003', tests.user_id('t2'), tests.user_id('b1'),
   'Plan de B1', 'active', null);

insert into public.meals (id, trainer_id, athlete_id, meal_plan_id, name, position, day_type, notes)
values
  ('00000000-0000-0000-0000-000000001011', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000001001', 'Desayuno', 1, 'all', 'Verdura libre'),
  ('00000000-0000-0000-0000-000000001012', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000001001', 'Intraentreno', 2, 'training', null),
  ('00000000-0000-0000-0000-000000001013', tests.user_id('t2'), tests.user_id('b1'),
   '00000000-0000-0000-0000-000000001003', 'Comida', 1, 'all', null);

insert into public.meal_options (id, trainer_id, athlete_id, meal_id, position, label, notes, created_at)
values
  ('00000000-0000-0000-0000-000000001021', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000001011', 0, null, null, '2026-12-01 08:00+00'),
  ('00000000-0000-0000-0000-000000001022', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000001011', 0, 'Tortitas', 'Con canela', '2026-12-02 08:00+00'),
  ('00000000-0000-0000-0000-000000001023', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000001012', 0, null, null, '2026-12-01 08:00+00'),
  ('00000000-0000-0000-0000-000000001024', tests.user_id('t2'), tests.user_id('b1'),
   '00000000-0000-0000-0000-000000001013', 0, null, null, '2026-12-01 08:00+00');

insert into public.meal_option_items (
  id, trainer_id, athlete_id, meal_option_id, food_id, position, amount, amount_unit
)
values
  ('00000000-0000-0000-0000-000000001031', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000001021', '00000000-0000-0000-0000-0000000010f1', 4, 80, 'g'),
  ('00000000-0000-0000-0000-000000001032', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000001021', '00000000-0000-0000-0000-0000000010f2', 2, 2, 'unit'),
  ('00000000-0000-0000-0000-000000001033', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000001022', '00000000-0000-0000-0000-0000000010f3', 0, 100, 'g'),
  ('00000000-0000-0000-0000-000000001034', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-000000001023', '00000000-0000-0000-0000-0000000010f4', 0, 150.5, 'g'),
  ('00000000-0000-0000-0000-000000001035', tests.user_id('t2'), tests.user_id('b1'),
   '00000000-0000-0000-0000-000000001024', '00000000-0000-0000-0000-0000000010f5', 0, 50, 'g');

-- A plan T1 wrote for X while X was his athlete (the link has ended since).
insert into public.meal_plans (id, trainer_id, athlete_id, name, status)
values ('00000000-0000-0000-0000-000000001004', tests.user_id('t1'), tests.user_id('x'),
        'Plan antiguo de X', 'draft');

insert into public.meals (id, trainer_id, athlete_id, meal_plan_id, name, position, day_type)
values ('00000000-0000-0000-0000-000000001014', tests.user_id('t1'), tests.user_id('x'),
        '00000000-0000-0000-0000-000000001004', 'Cena', 0, 'all');

insert into public.meal_options (id, trainer_id, athlete_id, meal_id, position)
values ('00000000-0000-0000-0000-000000001025', tests.user_id('t1'), tests.user_id('x'),
        '00000000-0000-0000-0000-000000001014', 0);

-- ---------------------------------------------------------------------------
-- Schema changes
-- ---------------------------------------------------------------------------

select hasnt_column('public', 'meals', 'target_protein_g', 'meals has no typed protein target');
select hasnt_column('public', 'meals', 'target_carbs_g', 'meals has no typed carbs target');
select hasnt_column('public', 'meals', 'target_fat_g', 'meals has no typed fat target');
select has_column('public', 'food_swaps', 'factor_max', 'food_swaps has factor_max');

select tests.authenticate_as(tests.user_id('t1'));

select lives_ok(
  $$ insert into public.food_swaps (trainer_id, nutrient_group, from_food_id, to_food_id, factor, factor_max)
     values (tests.user_id('t1'), 'carbs', '00000000-0000-0000-0000-0000000010f1',
             '00000000-0000-0000-0000-0000000010f4', 1.2, 1.3) $$,
  'a swap with a factor range 1.2–1.3 is accepted'
);

select lives_ok(
  $$ insert into public.food_swaps (trainer_id, nutrient_group, from_food_id, to_food_id, factor, factor_max)
     values (tests.user_id('t1'), 'carbs', '00000000-0000-0000-0000-0000000010f4',
             '00000000-0000-0000-0000-0000000010f1', 0.8, 0.8) $$,
  'a swap whose factor_max equals its factor is accepted'
);

select throws_ok(
  $$ insert into public.food_swaps (trainer_id, nutrient_group, from_food_id, to_food_id, factor, factor_max)
     values (tests.user_id('t1'), 'protein', '00000000-0000-0000-0000-0000000010f2',
             '00000000-0000-0000-0000-0000000010f4', 1.3, 1.2) $$,
  '23514', 'new row for relation "food_swaps" violates check constraint "food_swaps_factor_range_check"',
  'a swap whose factor_max is below its factor is rejected'
);

select tests.clear_authentication();

-- ---------------------------------------------------------------------------
-- The functions themselves
-- ---------------------------------------------------------------------------

select function_returns(
  'public', 'copy_meal_plan', array['uuid', 'uuid', 'text'], 'uuid',
  'copy_meal_plan(uuid, uuid, text) exists and returns a uuid'
);

select function_returns(
  'public', 'activate_meal_plan', array['uuid'], 'void',
  'activate_meal_plan(uuid) exists and returns void'
);

select function_returns(
  'public', 'duplicate_meal_option', array['uuid'], 'uuid',
  'duplicate_meal_option(uuid) exists and returns a uuid'
);

select is_empty(
  $$ select p.oid::regprocedure::text
     from pg_catalog.pg_proc p
     where p.oid in (
         'public.copy_meal_plan(uuid, uuid, text)'::regprocedure,
         'public.activate_meal_plan(uuid)'::regprocedure,
         'public.duplicate_meal_option(uuid)'::regprocedure
       )
       and (
         p.prosecdef
         or p.prolang <> (select l.oid from pg_catalog.pg_language l where l.lanname = 'plpgsql')
         or not coalesce(p.proconfig, '{}') @> array['search_path=""']
         or pg_catalog.obj_description(p.oid, 'pg_proc') is null
       ) $$,
  'the three functions are plpgsql, security invoker, with an empty search_path and a comment'
);

select ok(
  not has_function_privilege('anon', 'public.copy_meal_plan(uuid, uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.activate_meal_plan(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.duplicate_meal_option(uuid)', 'execute'),
  'anon cannot execute any of the three functions'
);

select ok(
  has_function_privilege('authenticated', 'public.copy_meal_plan(uuid, uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.activate_meal_plan(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.duplicate_meal_option(uuid)', 'execute'),
  'authenticated can execute the three functions'
);

-- grantee 0 is PUBLIC.
select is_empty(
  $$ select p.oid::regprocedure::text
     from pg_catalog.pg_proc p
     where p.oid in (
         'public.copy_meal_plan(uuid, uuid, text)'::regprocedure,
         'public.activate_meal_plan(uuid)'::regprocedure,
         'public.duplicate_meal_option(uuid)'::regprocedure
       )
       and exists (
         select 1
         from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
         where a.grantee = 0
       ) $$,
  'none of the three functions is executable by PUBLIC'
);

-- ---------------------------------------------------------------------------
-- copy_meal_plan
-- ---------------------------------------------------------------------------

select tests.authenticate_as(tests.user_id('t1'));

select lives_ok(
  $$ select set_config('test.copy_a2', public.copy_meal_plan(
       '00000000-0000-0000-0000-000000001001', tests.user_id('a2'), 'Volumen A2'
     )::text, true) $$,
  'T1 can copy A1''s plan to A2'
);

select results_eq(
  $$ select trainer_id, athlete_id, name, status, guidelines, copied_from_id
     from public.meal_plans where id = current_setting('test.copy_a2')::uuid $$,
  $$ values (tests.user_id('t1'), tests.user_id('a2'), 'Volumen A2'::text, 'draft'::text,
             'Beber 3 l de agua al día.'::text, '00000000-0000-0000-0000-000000001001'::uuid) $$,
  'the copy is A2''s draft plan by T1, with the guidelines and the lineage'
);

select results_eq(
  $$ select table_name, count(*) from tests.meal_plan_rows(current_setting('test.copy_a2')::uuid)
     group by table_name order by table_name $$,
  $$ values ('meal_option_items'::text, 4::bigint), ('meal_options', 3), ('meals', 2) $$,
  'the copy has as many rows per table as the source'
);

select bag_eq(
  $$ select * from tests.meal_plan_content(current_setting('test.copy_a2')::uuid) $$,
  $$ select * from tests.meal_plan_content('00000000-0000-0000-0000-000000001001') $$,
  'the copy keeps every meal, option and item (archived food and unit item included)'
);

-- Both breakfast options of the source sit at position 0; option 1 is the
-- one created first. The copy's rows share one created_at, so its positions
-- must say which one is first.
select results_eq(
  $$ select o.position, o.label from public.meal_options o
     join public.meals m on m.id = o.meal_id
     where m.meal_plan_id = current_setting('test.copy_a2')::uuid and m.name = 'Desayuno'
     order by o.position $$,
  $$ values (0::smallint, null::text), (1::smallint, 'Tortitas'::text) $$,
  'the copy numbers the breakfast options in display order: option 1 stays first'
);

select results_eq(
  $$ select distinct trainer_id, athlete_id
     from tests.meal_plan_rows(current_setting('test.copy_a2')::uuid) $$,
  $$ values (tests.user_id('t1'), tests.user_id('a2')) $$,
  'every row of the copy belongs to T1 and A2'
);

select is_empty(
  $$ select id from tests.meal_plan_rows(current_setting('test.copy_a2')::uuid)
     intersect
     select id from tests.meal_plan_rows('00000000-0000-0000-0000-000000001001') $$,
  'every row of the copy has a new id'
);

select results_eq(
  $$ select status, (select count(*) from tests.meal_plan_rows('00000000-0000-0000-0000-000000001001'))
     from public.meal_plans where id = '00000000-0000-0000-0000-000000001001' $$,
  $$ values ('active'::text, 9::bigint) $$,
  'the source stays active and keeps its rows'
);

select lives_ok(
  $$ select set_config('test.copy_a1', public.copy_meal_plan(
       '00000000-0000-0000-0000-000000001001', tests.user_id('a1'), null
     )::text, true) $$,
  'T1 can copy A1''s plan to A1 himself'
);

select results_eq(
  $$ select athlete_id, name, status from public.meal_plans
     where id = current_setting('test.copy_a1')::uuid $$,
  $$ values (tests.user_id('a1'), 'Volumen'::text, 'draft'::text) $$,
  'with no name, the copy keeps the source''s name'
);

select throws_ok(
  $$ select public.copy_meal_plan('00000000-0000-0000-0000-000000001003', tests.user_id('a1'), 'Robado') $$,
  'P0001', 'not_found',
  'T1 cannot copy T2''s plan: not_found'
);

select throws_ok(
  $$ select public.copy_meal_plan(gen_random_uuid(), tests.user_id('a1'), 'Nada') $$,
  'P0001', 'not_found',
  'an unknown source gives not_found'
);

select throws_ok(
  $$ select public.copy_meal_plan('00000000-0000-0000-0000-000000001001', tests.user_id('b1'), 'Intruso') $$,
  '42501', 'new row violates row-level security policy for table "meal_plans"',
  'T1 cannot copy a plan to B1, who is not his athlete (RLS)'
);

select throws_ok(
  $$ select public.copy_meal_plan('00000000-0000-0000-0000-000000001001', tests.user_id('x'), 'Vuelta') $$,
  '42501', 'new row violates row-level security policy for table "meal_plans"',
  'T1 cannot copy a plan to X, whose link ended (RLS)'
);

select throws_ok(
  $$ select public.copy_meal_plan(null, tests.user_id('a1'), 'Plan') $$,
  'P0001', 'invalid_request',
  'a copy with no source gives invalid_request'
);

select throws_ok(
  $$ select public.copy_meal_plan('00000000-0000-0000-0000-000000001001', null, 'Plan') $$,
  'P0001', 'invalid_request',
  'a copy with no target athlete gives invalid_request'
);

select results_eq(
  $$ select count(*) from public.meal_plans where copied_from_id is not null $$,
  $$ values (2::bigint) $$,
  'the refused copies left no plan behind'
);

-- ---------------------------------------------------------------------------
-- duplicate_meal_option
-- ---------------------------------------------------------------------------

select lives_ok(
  $$ select set_config('test.dup', public.duplicate_meal_option(
       '00000000-0000-0000-0000-000000001021')::text, true) $$,
  'T1 can duplicate option 1 of A1''s breakfast'
);

select results_eq(
  $$ select id, position from public.meal_options
     where meal_id = '00000000-0000-0000-0000-000000001011'
     order by position, created_at, id $$,
  $$ values ('00000000-0000-0000-0000-000000001021'::uuid, 0::smallint),
            (current_setting('test.dup')::uuid, 1::smallint),
            ('00000000-0000-0000-0000-000000001022'::uuid, 2::smallint) $$,
  'the copy comes right after its source, though every option had position 0, and option 1 stays first'
);

select bag_eq(
  $$ select * from tests.option_items(current_setting('test.dup')::uuid) $$,
  $$ select * from tests.option_items('00000000-0000-0000-0000-000000001021') $$,
  'the copy has the same items, in the same order'
);

select results_eq(
  $$ select food_id, position from public.meal_option_items
     where meal_option_id = current_setting('test.dup')::uuid
     order by position $$,
  $$ values ('00000000-0000-0000-0000-0000000010f2'::uuid, 0::smallint),
            ('00000000-0000-0000-0000-0000000010f1'::uuid, 1::smallint) $$,
  'the copy''s items are numbered 0, 1 in display order (the source has 2 and 4)'
);

select results_eq(
  $$ select trainer_id, athlete_id, meal_id, label, notes from public.meal_options
     where id = current_setting('test.dup')::uuid $$,
  $$ values (tests.user_id('t1'), tests.user_id('a1'), '00000000-0000-0000-0000-000000001011'::uuid,
             null::text, null::text) $$,
  'the copy belongs to the same meal, trainer and athlete'
);

select lives_ok(
  $$ select set_config('test.dup2', public.duplicate_meal_option(
       '00000000-0000-0000-0000-000000001022')::text, true) $$,
  'T1 can duplicate the last option'
);

select results_eq(
  $$ select id, position, label, notes from public.meal_options
     where meal_id = '00000000-0000-0000-0000-000000001011'
     order by position, created_at, id $$,
  $$ values ('00000000-0000-0000-0000-000000001021'::uuid, 0::smallint, null::text, null::text),
            (current_setting('test.dup')::uuid, 1::smallint, null, null),
            ('00000000-0000-0000-0000-000000001022'::uuid, 2::smallint, 'Tortitas', 'Con canela'),
            (current_setting('test.dup2')::uuid, 3::smallint, 'Tortitas', 'Con canela') $$,
  'the copy of the last option comes last, with its label and notes'
);

select throws_ok(
  $$ select public.duplicate_meal_option('00000000-0000-0000-0000-000000001024') $$,
  'P0001', 'not_found',
  'T1 cannot duplicate an option of T2''s plan: not_found'
);

select throws_ok(
  $$ select public.duplicate_meal_option(null) $$,
  'P0001', 'invalid_request',
  'duplicating no option gives invalid_request'
);

-- ---------------------------------------------------------------------------
-- activate_meal_plan
-- ---------------------------------------------------------------------------

select lives_ok(
  $$ select public.activate_meal_plan('00000000-0000-0000-0000-000000001002') $$,
  'T1 can activate A1''s draft plan'
);

select results_eq(
  $$ select id, status from public.meal_plans
     where id in ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000001002')
     order by id $$,
  $$ values ('00000000-0000-0000-0000-000000001001'::uuid, 'archived'::text),
            ('00000000-0000-0000-0000-000000001002'::uuid, 'active'::text) $$,
  'the draft is active and the previous active plan archived'
);

select lives_ok(
  $$ select public.activate_meal_plan('00000000-0000-0000-0000-000000001002') $$,
  'activating the active plan again is a no-op'
);

select lives_ok(
  $$ select public.activate_meal_plan('00000000-0000-0000-0000-000000001001') $$,
  'T1 can activate an archived plan again'
);

select results_eq(
  $$ select id, status from public.meal_plans
     where athlete_id = tests.user_id('a1') and status = 'active' $$,
  $$ values ('00000000-0000-0000-0000-000000001001'::uuid, 'active'::text) $$,
  'A1 has exactly one active plan, the reactivated one'
);

select throws_ok(
  $$ select public.activate_meal_plan('00000000-0000-0000-0000-000000001003') $$,
  'P0001', 'not_found',
  'T1 cannot activate T2''s plan: not_found'
);

select throws_ok(
  $$ select public.activate_meal_plan(null) $$,
  'P0001', 'invalid_request',
  'activating no plan gives invalid_request'
);

-- X's link with T1 has ended: T1 no longer reaches the plan he wrote for X.
select throws_ok(
  $$ select public.copy_meal_plan('00000000-0000-0000-0000-000000001004', tests.user_id('a1'), 'De X') $$,
  'P0001', 'not_found',
  'T1 cannot copy the plan of X, a former athlete: not_found'
);

select throws_ok(
  $$ select public.duplicate_meal_option('00000000-0000-0000-0000-000000001025') $$,
  'P0001', 'not_found',
  'T1 cannot duplicate an option of X''s plan: not_found'
);

select throws_ok(
  $$ select public.activate_meal_plan('00000000-0000-0000-0000-000000001004') $$,
  'P0001', 'not_found',
  'T1 cannot activate X''s plan: not_found'
);

-- As postgres: T1 cannot read B1's plan.
select tests.clear_authentication();

select results_eq(
  $$ select status from public.meal_plans where id = '00000000-0000-0000-0000-000000001003' $$,
  $$ values ('active'::text) $$,
  'B1''s plan by T2 is still active'
);

select tests.authenticate_as(tests.user_id('t1'));

-- ---------------------------------------------------------------------------
-- Daily targets: saving twice on one date overwrites (upsert on the natural key)
-- ---------------------------------------------------------------------------

select lives_ok(
  $$ insert into public.macro_targets (trainer_id, athlete_id, effective_on, day_type, protein_g, carbs_g, fat_g, note)
     values
       (tests.user_id('t1'), tests.user_id('a1'), '2026-12-14', 'training', 150, 300, 60, 'Inicio'),
       (tests.user_id('t1'), tests.user_id('a1'), '2026-12-14', 'rest', 150, 250, 60, 'Inicio')
     on conflict (athlete_id, effective_on, day_type) do update
     set protein_g = excluded.protein_g, carbs_g = excluded.carbs_g,
         fat_g = excluded.fat_g, note = excluded.note $$,
  'T1 can save A1''s daily targets for a date'
);

select lives_ok(
  $$ insert into public.macro_targets (trainer_id, athlete_id, effective_on, day_type, protein_g, carbs_g, fat_g, note)
     values
       (tests.user_id('t1'), tests.user_id('a1'), '2026-12-14', 'training', 160, 280.5, 65, 'Déficit'),
       (tests.user_id('t1'), tests.user_id('a1'), '2026-12-14', 'rest', 160, 230.5, 65, 'Déficit')
     on conflict (athlete_id, effective_on, day_type) do update
     set protein_g = excluded.protein_g, carbs_g = excluded.carbs_g,
         fat_g = excluded.fat_g, note = excluded.note $$,
  'T1 can save them again for the same date'
);

select results_eq(
  $$ select day_type, protein_g, carbs_g, fat_g, note from public.macro_targets
     where athlete_id = tests.user_id('a1') and effective_on = '2026-12-14'
     order by day_type $$,
  $$ values ('rest'::text, 160::numeric, 230.5::numeric, 65::numeric, 'Déficit'::text),
            ('training', 160, 280.5, 65, 'Déficit') $$,
  'the date has one row per day type, with the second values'
);

-- ---------------------------------------------------------------------------
-- Deletes against logs: a meal with logs is refused; an option a log names
-- is deleted and the log keeps the meal (docs/schema-v1.md §4).
-- ---------------------------------------------------------------------------

select tests.clear_authentication();

insert into public.meal_logs (athlete_id, meal_id, logged_on, meal_option_id)
values (tests.user_id('a1'), '00000000-0000-0000-0000-000000001011', '2026-12-15',
        '00000000-0000-0000-0000-000000001022');

select tests.authenticate_as(tests.user_id('t1'));

select throws_ok(
  $$ delete from public.meals where id = '00000000-0000-0000-0000-000000001011' $$,
  '23503', null,
  'T1 cannot delete a meal that has logs'
);

select isnt_empty(
  $$ delete from public.meal_options where id = '00000000-0000-0000-0000-000000001022' returning id $$,
  'T1 can delete an option a log names'
);

select results_eq(
  $$ select count(*) from public.meal_logs
     where meal_id = '00000000-0000-0000-0000-000000001011' and meal_option_id is null $$,
  $$ values (1::bigint) $$,
  'the log keeps its meal, with no option'
);

-- ---------------------------------------------------------------------------
-- An athlete cannot use them
-- ---------------------------------------------------------------------------

select tests.authenticate_as(tests.user_id('a1'));

select throws_ok(
  $$ select public.copy_meal_plan('00000000-0000-0000-0000-000000001001', tests.user_id('a1'), 'Mío') $$,
  'P0001', 'not_found',
  'A1 cannot copy his own plan'
);

select throws_ok(
  $$ select public.duplicate_meal_option('00000000-0000-0000-0000-000000001021') $$,
  'P0001', 'not_found',
  'A1 cannot duplicate an option of his own plan'
);

select throws_ok(
  $$ select public.activate_meal_plan('00000000-0000-0000-0000-000000001002') $$,
  'P0001', 'not_found',
  'A1 cannot activate his own plan'
);

select results_eq(
  $$ select count(*), count(*) filter (where status = 'active') from public.meal_plans
     where athlete_id = tests.user_id('a1') $$,
  $$ values (3::bigint, 1::bigint) $$,
  'A1 sees his three plans, one active: nothing more was written'
);

select results_eq(
  $$ select count(*) from public.meal_options
     where meal_id = '00000000-0000-0000-0000-000000001011' $$,
  $$ values (3::bigint) $$,
  'and no option was added to his breakfast'
);

-- U, with no links and no trainers row.
select tests.authenticate_as(tests.user_id('u'));

select throws_ok(
  $$ select public.copy_meal_plan('00000000-0000-0000-0000-000000001001', tests.user_id('u'), 'Mío') $$,
  'P0001', 'not_found',
  'U cannot copy T1''s plan'
);

select tests.clear_authentication();

select * from finish();

rollback;
