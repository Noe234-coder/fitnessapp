-- Ending a trainer link (a trainer change): the trigger
-- archive_plans_on_link_end archives the athlete's active mesocycle and meal
-- plan from that trainer, so a new trainer can activate his own.
-- Fixtures (supabase/seed.sql): t1 (self-linked trainer) with a1, a2; t2 with b1;
-- x former athlete of t1.
--
-- Row ids: 00000000-0000-0000-0000-0000000009<kind><n>, kind 0 mesocycles,
-- 1 meal plans. 2026-11-02 and 2026-12-07 are Mondays.

begin;

select plan(12);

insert into public.mesocycles (id, trainer_id, athlete_id, name, starts_on, status)
values
  ('00000000-0000-0000-0000-000000000901', tests.user_id('t1'), tests.user_id('a1'),
   'Bloque activo de A1', '2026-11-02', 'active'),
  ('00000000-0000-0000-0000-000000000902', tests.user_id('t1'), tests.user_id('a1'),
   'Borrador de A1', null, 'draft'),
  ('00000000-0000-0000-0000-000000000903', tests.user_id('t1'), tests.user_id('a2'),
   'Bloque activo de A2', '2026-11-02', 'active'),
  ('00000000-0000-0000-0000-000000000904', tests.user_id('t1'), tests.user_id('x'),
   'Bloque de X', '2026-11-02', 'active'),
  ('00000000-0000-0000-0000-000000000905', tests.user_id('t2'), tests.user_id('b1'),
   'Bloque activo de B1', '2026-11-02', 'active');

insert into public.meal_plans (id, trainer_id, athlete_id, name, status)
values
  ('00000000-0000-0000-0000-000000000911', tests.user_id('t1'), tests.user_id('a1'),
   'Plan activo de A1', 'active'),
  ('00000000-0000-0000-0000-000000000912', tests.user_id('t1'), tests.user_id('a2'),
   'Plan activo de A2', 'active');

-- ---------------------------------------------------------------------------
-- The trigger and its function
-- ---------------------------------------------------------------------------

select has_trigger(
  'public', 'trainer_athletes', 'archive_plans_on_link_end',
  'trainer_athletes has the archive_plans_on_link_end trigger'
);

select ok(
  not has_function_privilege('authenticated', 'private.archive_plans_on_link_end()', 'execute')
  and not has_function_privilege('anon', 'private.archive_plans_on_link_end()', 'execute'),
  'Neither authenticated nor anon can execute the trigger function'
);

-- ---------------------------------------------------------------------------
-- T1's link to A1 ends
-- ---------------------------------------------------------------------------

select lives_ok(
  $$ update public.trainer_athletes set ended_at = now()
     where trainer_id = tests.user_id('t1') and athlete_id = tests.user_id('a1')
       and ended_at is null $$,
  'The link T1 → A1 can be ended'
);

select is(
  (select status from public.mesocycles where id = '00000000-0000-0000-0000-000000000901'),
  'archived',
  'A1''s active mesocycle from T1 is archived'
);

select is(
  (select status from public.mesocycles where id = '00000000-0000-0000-0000-000000000902'),
  'draft',
  'A1''s draft mesocycle is left as it is'
);

select is(
  (select status from public.meal_plans where id = '00000000-0000-0000-0000-000000000911'),
  'archived',
  'A1''s active meal plan from T1 is archived'
);

select is(
  (select count(*)::int from public.mesocycles where id = '00000000-0000-0000-0000-000000000901'),
  1,
  'The archived mesocycle is kept, not deleted'
);

select is(
  (select array_agg(status order by id) from public.mesocycles
   where id in ('00000000-0000-0000-0000-000000000903', '00000000-0000-0000-0000-000000000905')),
  array['active', 'active'],
  'Other athletes'' active mesocycles (A2 by T1, B1 by T2) stay active'
);

select is(
  (select status from public.meal_plans where id = '00000000-0000-0000-0000-000000000912'),
  'active',
  'A2''s active meal plan stays active'
);

-- ---------------------------------------------------------------------------
-- The new trainer can activate his own plans
-- ---------------------------------------------------------------------------

insert into public.trainer_athletes (trainer_id, athlete_id)
values (tests.user_id('t2'), tests.user_id('a1'));

select lives_ok(
  $$ insert into public.mesocycles (id, trainer_id, athlete_id, name, starts_on, status)
     values ('00000000-0000-0000-0000-000000000906', tests.user_id('t2'), tests.user_id('a1'),
             'Bloque de A1 con T2', '2026-12-07', 'active') $$,
  'T2 can give A1 an active mesocycle after the trainer change'
);

select lives_ok(
  $$ insert into public.meal_plans (id, trainer_id, athlete_id, name, status)
     values ('00000000-0000-0000-0000-000000000913', tests.user_id('t2'), tests.user_id('a1'),
             'Plan de A1 con T2', 'active') $$,
  'T2 can give A1 an active meal plan after the trainer change'
);

-- ---------------------------------------------------------------------------
-- A link that had already ended: nothing changes
-- ---------------------------------------------------------------------------

update public.trainer_athletes set ended_at = ended_at - interval '1 day'
where trainer_id = tests.user_id('t1') and athlete_id = tests.user_id('x');

select is(
  (select status from public.mesocycles where id = '00000000-0000-0000-0000-000000000904'),
  'active',
  'Changing an ended link''s ended_at again archives nothing'
);

select * from finish();

rollback;
