-- The meals screen's writes through the offline outbox (step 9): a tick is
-- an upsert of meal_logs on its natural key (athlete_id, meal_id,
-- logged_on) without an id, changing the option is the same upsert, and
-- unticking deletes by that key (docs/schema-v1.md D12).
-- Fixtures (supabase/seed.sql): t1 (self-linked trainer) with a1.
--
-- Row ids: 00000000-0000-0000-0000-00000000c9<kind><n>: kind 1 meal plan,
-- 2 meal, 3 meal option.

begin;

select plan(7);

insert into public.meal_plans (id, trainer_id, athlete_id, name, status)
values ('00000000-0000-0000-0000-00000000c911', tests.user_id('t1'), tests.user_id('a1'),
        'Plan de A1', 'active');

insert into public.meals (id, trainer_id, athlete_id, meal_plan_id, name, position)
values ('00000000-0000-0000-0000-00000000c921', tests.user_id('t1'), tests.user_id('a1'),
        '00000000-0000-0000-0000-00000000c911', 'Desayuno', 1);

insert into public.meal_options (id, trainer_id, athlete_id, meal_id, position, label)
values
  ('00000000-0000-0000-0000-00000000c931', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-00000000c921', 1, null),
  ('00000000-0000-0000-0000-00000000c932', tests.user_id('t1'), tests.user_id('a1'),
   '00000000-0000-0000-0000-00000000c921', 2, 'Con avena');

select tests.authenticate_as(tests.user_id('a1'));

select lives_ok(
  $$ insert into public.meal_logs (athlete_id, meal_id, logged_on, meal_option_id)
     values (tests.user_id('a1'), '00000000-0000-0000-0000-00000000c921', '2026-12-12',
             '00000000-0000-0000-0000-00000000c931')
     on conflict (athlete_id, meal_id, logged_on)
     do update set meal_option_id = excluded.meal_option_id $$,
  'A1 can tick a meal with an upsert on the natural key, without an id'
);

select lives_ok(
  $$ insert into public.meal_logs (athlete_id, meal_id, logged_on, meal_option_id)
     values (tests.user_id('a1'), '00000000-0000-0000-0000-00000000c921', '2026-12-12',
             '00000000-0000-0000-0000-00000000c932')
     on conflict (athlete_id, meal_id, logged_on)
     do update set meal_option_id = excluded.meal_option_id $$,
  'The same upsert with another option (a retry, or a second device) lives'
);

select results_eq(
  $$ select count(*)::int, min(meal_option_id::text) from public.meal_logs
     where meal_id = '00000000-0000-0000-0000-00000000c921' $$,
  $$ values (1, '00000000-0000-0000-0000-00000000c932') $$,
  'The two upserts left one row, with the later option'
);

select lives_ok(
  $$ insert into public.meal_logs (athlete_id, meal_id, logged_on, meal_option_id)
     values (tests.user_id('a1'), '00000000-0000-0000-0000-00000000c921', '2026-12-13', null)
     on conflict (athlete_id, meal_id, logged_on)
     do update set meal_option_id = excluded.meal_option_id $$,
  'A1 can tick the same meal on another day, with no option'
);

select isnt_empty(
  $$ delete from public.meal_logs
     where athlete_id = tests.user_id('a1')
       and meal_id = '00000000-0000-0000-0000-00000000c921'
       and logged_on = '2026-12-12'
     returning id $$,
  'A1 can untick by the natural key'
);

select results_eq(
  $$ select logged_on from public.meal_logs
     where meal_id = '00000000-0000-0000-0000-00000000c921' $$,
  $$ values ('2026-12-13'::date) $$,
  'Unticking removed only that day''s row'
);

select is_empty(
  $$ delete from public.meal_logs
     where athlete_id = tests.user_id('a1')
       and meal_id = '00000000-0000-0000-0000-00000000c921'
       and logged_on = '2026-12-12'
     returning id $$,
  'Unticking again (a retry) deletes nothing and does not fail'
);

select tests.clear_authentication();

select * from finish();

rollback;
