-- The trainer's "reviewed" mark on check-ins (checkin_reviews) and the
-- athletes list's last activity (athlete_last_activity), step 11
-- (docs/superpowers/specs/2026-12-18-trainer-review-design.md; schema-v1 §4,
-- §5, §6).
-- Fixtures (supabase/seed.sql): t1 (self-linked trainer) with a1, a2; t2 with
-- b1; x former athlete of t1; u with no links.
--
-- Row ids: 00000000-0000-0000-0000-00000000c1<kind><n>: kind 0 exercise,
-- 1 mesocycle, 2 training day, 3 session, 4 meal plan, 5 meal, 6 meal log,
-- 7 check-in (…c171 A1, …c172 A2, …c173 B1, …c174 X, …c175 A1's second),
-- 8 review. 2026-12-07 and 2026-12-14 are Mondays.

begin;

select plan(44);

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres; rolled back at the end)
-- ---------------------------------------------------------------------------

insert into public.weekly_checkins (id, athlete_id, week_starts_on, energy)
values
  ('00000000-0000-0000-0000-00000000c171', tests.user_id('a1'), '2026-12-07', 'high'),
  ('00000000-0000-0000-0000-00000000c172', tests.user_id('a2'), '2026-12-07', 'high'),
  ('00000000-0000-0000-0000-00000000c173', tests.user_id('b1'), '2026-12-07', 'high'),
  ('00000000-0000-0000-0000-00000000c174', tests.user_id('x'), '2026-12-07', 'high'),
  ('00000000-0000-0000-0000-00000000c175', tests.user_id('a1'), '2026-12-14', 'low');

-- ---------------------------------------------------------------------------
-- Structure
-- ---------------------------------------------------------------------------

select has_table('public', 'checkin_reviews', 'checkin_reviews exists');

select col_is_unique(
  'public', 'checkin_reviews', array['weekly_checkin_id', 'trainer_id'],
  'one review per check-in per trainer'
);

select col_is_unique(
  'public', 'weekly_checkins', array['id', 'athlete_id'],
  'weekly_checkins has unique (id, athlete_id), the composite FK target'
);

select fk_ok(
  'public', 'checkin_reviews', array['weekly_checkin_id', 'athlete_id'],
  'public', 'weekly_checkins', array['id', 'athlete_id'],
  'the review points at its check-in with (weekly_checkin_id, athlete_id)'
);

select is(
  (select confdeltype::text from pg_constraint
   where conname = 'checkin_reviews_weekly_checkin_id_athlete_id_fkey'),
  'c',
  'a deleted check-in takes its reviews (on delete cascade)'
);

select is(
  (select confdeltype::text from pg_constraint
   where conname = 'checkin_reviews_trainer_id_fkey'),
  'r',
  'trainer_id is on delete restrict'
);

-- ---------------------------------------------------------------------------
-- T1 marks A1's check-in
-- ---------------------------------------------------------------------------

select tests.authenticate_as(tests.user_id('t1'));

select lives_ok(
  $$ insert into public.checkin_reviews (weekly_checkin_id, athlete_id, trainer_id, reviewed_at)
     values ('00000000-0000-0000-0000-00000000c171', tests.user_id('a1'), tests.user_id('t1'),
             '2001-01-01')
     on conflict (weekly_checkin_id, trainer_id)
     do update set athlete_id = excluded.athlete_id $$,
  'T1 marks A1''s check-in (upsert on the natural key)'
);

select is(
  (select reviewed_at from public.checkin_reviews
   where weekly_checkin_id = '00000000-0000-0000-0000-00000000c171'),
  now(),
  'reviewed_at is the server''s now(), not the value the client sent'
);

-- Force an old reviewed_at (as postgres, trigger off) to see it move.
select tests.clear_authentication();
alter table public.checkin_reviews disable trigger set_reviewed_at;
update public.checkin_reviews set reviewed_at = '2026-01-01'
where weekly_checkin_id = '00000000-0000-0000-0000-00000000c171';
alter table public.checkin_reviews enable trigger set_reviewed_at;
select tests.authenticate_as(tests.user_id('t1'));

select lives_ok(
  $$ insert into public.checkin_reviews (weekly_checkin_id, athlete_id, trainer_id)
     values ('00000000-0000-0000-0000-00000000c171', tests.user_id('a1'), tests.user_id('t1'))
     on conflict (weekly_checkin_id, trainer_id)
     do update set athlete_id = excluded.athlete_id $$,
  'T1 marks the same check-in again'
);

select results_eq(
  $$ select count(*)::int, max(reviewed_at) = now()
     from public.checkin_reviews
     where weekly_checkin_id = '00000000-0000-0000-0000-00000000c171' $$,
  $$ values (1, true) $$,
  'marking twice keeps one row and moves reviewed_at to now()'
);

select isnt_empty(
  $$ update public.checkin_reviews set reviewed_at = '2001-01-01'
     where weekly_checkin_id = '00000000-0000-0000-0000-00000000c171'
     returning id $$,
  'T1 may update his review row'
);

select is(
  (select reviewed_at from public.checkin_reviews
   where weekly_checkin_id = '00000000-0000-0000-0000-00000000c171'),
  now(),
  'an update cannot set reviewed_at either'
);

select throws_ok(
  $$ update public.checkin_reviews
     set weekly_checkin_id = '00000000-0000-0000-0000-00000000c175'
     where weekly_checkin_id = '00000000-0000-0000-0000-00000000c171' $$,
  '23514',
  'log_ownership_immutable',
  'a review cannot be moved to another check-in'
);

select throws_ok(
  $$ insert into public.checkin_reviews (weekly_checkin_id, athlete_id, trainer_id)
     values ('00000000-0000-0000-0000-00000000c172', tests.user_id('a1'), tests.user_id('t1')) $$,
  '23503',
  'insert or update on table "checkin_reviews" violates foreign key constraint "checkin_reviews_weekly_checkin_id_athlete_id_fkey"',
  'the composite FK rejects a review of A2''s check-in under A1'
);

select lives_ok(
  $$ insert into public.checkin_reviews (weekly_checkin_id, athlete_id, trainer_id)
     values ('00000000-0000-0000-0000-00000000c172', tests.user_id('a2'), tests.user_id('t1')) $$,
  'T1 marks A2''s check-in'
);

select throws_ok(
  $$ insert into public.checkin_reviews (weekly_checkin_id, athlete_id, trainer_id)
     values ('00000000-0000-0000-0000-00000000c173', tests.user_id('b1'), tests.user_id('t1')) $$,
  '42501',
  'new row violates row-level security policy for table "checkin_reviews"',
  'T1 cannot mark B1''s check-in (T2''s athlete)'
);

select throws_ok(
  $$ insert into public.checkin_reviews (weekly_checkin_id, athlete_id, trainer_id)
     values ('00000000-0000-0000-0000-00000000c174', tests.user_id('x'), tests.user_id('t1')) $$,
  '42501',
  'new row violates row-level security policy for table "checkin_reviews"',
  'T1 cannot mark X''s check-in (former athlete)'
);

select throws_ok(
  $$ insert into public.checkin_reviews (weekly_checkin_id, athlete_id, trainer_id)
     values ('00000000-0000-0000-0000-00000000c172', tests.user_id('a2'), tests.user_id('t2')) $$,
  '42501',
  'new row violates row-level security policy for table "checkin_reviews"',
  'T1 cannot write a review in T2''s name'
);

select throws_ok(
  $$ delete from public.checkin_reviews $$,
  '42501',
  'permission denied for table checkin_reviews',
  'T1 cannot delete reviews (no delete privilege)'
);

-- ---------------------------------------------------------------------------
-- A1, the athlete
-- ---------------------------------------------------------------------------

select tests.authenticate_as(tests.user_id('a1'));

select results_eq(
  $$ select weekly_checkin_id from public.checkin_reviews $$,
  $$ values ('00000000-0000-0000-0000-00000000c171'::uuid) $$,
  'A1 reads the review of his own check-in, and only that'
);

select throws_ok(
  $$ insert into public.checkin_reviews (weekly_checkin_id, athlete_id, trainer_id)
     values ('00000000-0000-0000-0000-00000000c175', tests.user_id('a1'), tests.user_id('t1')) $$,
  '42501',
  'new row violates row-level security policy for table "checkin_reviews"',
  'A1 cannot mark his own check-in in T1''s name'
);

select throws_ok(
  $$ insert into public.checkin_reviews (weekly_checkin_id, athlete_id, trainer_id)
     values ('00000000-0000-0000-0000-00000000c175', tests.user_id('a1'), tests.user_id('a1')) $$,
  '42501',
  'new row violates row-level security policy for table "checkin_reviews"',
  'A1 cannot mark his own check-in in his own name (not a trainer)'
);

select is_empty(
  $$ update public.checkin_reviews set athlete_id = athlete_id returning id $$,
  'A1 cannot update a review'
);

select lives_ok(
  $$ update public.weekly_checkins set energy = 'low'
     where id = '00000000-0000-0000-0000-00000000c171' $$,
  'A1 can still edit his reviewed check-in'
);

-- ---------------------------------------------------------------------------
-- mark_checkin_reviewed(): marks only the version the trainer was shown
-- ---------------------------------------------------------------------------

select tests.authenticate_as(tests.user_id('t1'));

select throws_ok(
  $$ select public.mark_checkin_reviewed('00000000-0000-0000-0000-00000000c175', '2001-01-01') $$,
  'P0001',
  'checkin_changed',
  'marking a check-in that changed since it was shown raises checkin_changed'
);

select is_empty(
  $$ select id from public.checkin_reviews
     where weekly_checkin_id = '00000000-0000-0000-0000-00000000c175' $$,
  'the refused mark wrote nothing'
);

select is(
  public.mark_checkin_reviewed(
    '00000000-0000-0000-0000-00000000c175',
    (select updated_at from public.weekly_checkins
     where id = '00000000-0000-0000-0000-00000000c175')
  ),
  now(),
  'marking the version shown upserts the review and returns the server''s reviewed_at'
);

select throws_ok(
  $$ select public.mark_checkin_reviewed('00000000-0000-0000-0000-00000000c173', now()) $$,
  'P0001',
  'not_found',
  'T1 cannot mark B1''s check-in through the function (not_found)'
);

select throws_ok(
  $$ select public.mark_checkin_reviewed('00000000-0000-0000-0000-00000000c175', null) $$,
  'P0001',
  'invalid_request',
  'a missing updated_at is an invalid request'
);

select tests.authenticate_as(tests.user_id('a1'));

select throws_ok(
  $$ select public.mark_checkin_reviewed('00000000-0000-0000-0000-00000000c175', now()) $$,
  '42501',
  'new row violates row-level security policy for table "checkin_reviews"',
  'A1 cannot mark his own check-in through the function'
);

select ok(
  not has_function_privilege('anon', 'public.mark_checkin_reviewed(uuid, timestamptz)', 'execute')
  and has_function_privilege('authenticated', 'public.mark_checkin_reviewed(uuid, timestamptz)', 'execute'),
  'mark_checkin_reviewed is executable by authenticated, not by anon'
);

-- ---------------------------------------------------------------------------
-- B1 and U read nothing; anon has nothing
-- ---------------------------------------------------------------------------

select tests.authenticate_as(tests.user_id('b1'));

select is_empty(
  $$ select id from public.checkin_reviews $$,
  'B1 reads no review'
);

select tests.authenticate_as(tests.user_id('u'));

select is_empty(
  $$ select id from public.checkin_reviews $$,
  'U reads no review'
);

select tests.clear_authentication();

select ok(
  not has_table_privilege('anon', 'public.checkin_reviews', 'select, insert, update, delete'),
  'anon has no privilege on checkin_reviews'
);

select ok(
  not has_table_privilege('authenticated', 'public.checkin_reviews', 'delete'),
  'authenticated has no delete on checkin_reviews'
);

select ok(
  not has_table_privilege('anon', 'public.athlete_last_activity', 'select'),
  'anon cannot read athlete_last_activity'
);

-- ---------------------------------------------------------------------------
-- A trainer change: T2 marks the same check-in in his own row
-- ---------------------------------------------------------------------------

update public.trainer_athletes set ended_at = now()
where athlete_id = tests.user_id('a1') and ended_at is null;
insert into public.trainer_athletes (trainer_id, athlete_id)
values (tests.user_id('t2'), tests.user_id('a1'));

select tests.authenticate_as(tests.user_id('t2'));

select lives_ok(
  $$ insert into public.checkin_reviews (weekly_checkin_id, athlete_id, trainer_id)
     values ('00000000-0000-0000-0000-00000000c171', tests.user_id('a1'), tests.user_id('t2'))
     on conflict (weekly_checkin_id, trainer_id)
     do update set athlete_id = excluded.athlete_id $$,
  'T2 (A1''s new trainer) marks the same check-in'
);

select results_eq(
  $$ select trainer_id from public.checkin_reviews $$,
  $$ values (tests.user_id('t2')) $$,
  'T2 sees his own row only, not T1''s'
);

select tests.authenticate_as(tests.user_id('t1'));

select is_empty(
  $$ select id from public.checkin_reviews
     where weekly_checkin_id = '00000000-0000-0000-0000-00000000c171' $$,
  'T1 no longer reads his review of his former athlete'
);

select tests.clear_authentication();

select is(
  (select count(*)::int from public.checkin_reviews
   where weekly_checkin_id = '00000000-0000-0000-0000-00000000c171'),
  2,
  'the check-in has two reviews, one per trainer'
);

-- Back to the fixtures' links for the view tests.
delete from public.trainer_athletes
where trainer_id = tests.user_id('t2') and athlete_id = tests.user_id('a1');
update public.trainer_athletes set ended_at = null
where trainer_id = tests.user_id('t1') and athlete_id = tests.user_id('a1');

-- ---------------------------------------------------------------------------
-- Deleting the check-in removes its reviews
-- ---------------------------------------------------------------------------

delete from public.weekly_checkins where id = '00000000-0000-0000-0000-00000000c171';

select is(
  (select count(*)::int from public.checkin_reviews
   where weekly_checkin_id = '00000000-0000-0000-0000-00000000c171'),
  0,
  'deleting the check-in deleted its reviews'
);

-- ---------------------------------------------------------------------------
-- athlete_last_activity
-- ---------------------------------------------------------------------------

insert into public.exercises (id, trainer_id, name)
values ('00000000-0000-0000-0000-00000000c101', tests.user_id('t1'), 'Press');
insert into public.mesocycles (id, trainer_id, athlete_id, name, starts_on, status)
values ('00000000-0000-0000-0000-00000000c111', tests.user_id('t1'), tests.user_id('a1'),
        'Bloque', '2026-12-07', 'active');
insert into public.training_days (id, trainer_id, athlete_id, mesocycle_id, name, position, kind)
values ('00000000-0000-0000-0000-00000000c121', tests.user_id('t1'), tests.user_id('a1'),
        '00000000-0000-0000-0000-00000000c111', 'Torso', 1, 'training');
insert into public.training_sessions (id, athlete_id, training_day_id, program_week, performed_on)
values
  ('00000000-0000-0000-0000-00000000c131', tests.user_id('a1'),
   '00000000-0000-0000-0000-00000000c121', 1, '2026-12-08'),
  ('00000000-0000-0000-0000-00000000c132', tests.user_id('a1'),
   '00000000-0000-0000-0000-00000000c121', 2, '2026-12-15');
insert into public.meal_plans (id, trainer_id, athlete_id, name, status)
values ('00000000-0000-0000-0000-00000000c141', tests.user_id('t1'), tests.user_id('a1'),
        'Volumen', 'active');
insert into public.meals (id, trainer_id, athlete_id, meal_plan_id, name, position)
values ('00000000-0000-0000-0000-00000000c151', tests.user_id('t1'), tests.user_id('a1'),
        '00000000-0000-0000-0000-00000000c141', 'Desayuno', 1);
insert into public.meal_logs (athlete_id, meal_id, logged_on)
values (tests.user_id('a1'), '00000000-0000-0000-0000-00000000c151', '2026-12-16');
insert into public.daily_metrics (athlete_id, recorded_on, steps)
values
  (tests.user_id('a1'), '2026-12-10', 8000),
  (tests.user_id('a1'), '2026-12-17', 9000),
  (tests.user_id('b1'), '2026-12-17', 7000);
insert into public.body_measurements (athlete_id, measured_on, neck_cm)
values (tests.user_id('a1'), '2026-12-14', 38);

select tests.authenticate_as(tests.user_id('t1'));

select results_eq(
  $$ select last_session_on, last_daily_on, last_meal_on, last_measurement_on,
            last_checkin_at = now()
     from public.athlete_last_activity
     where athlete_id = tests.user_id('a1') $$,
  $$ values ('2026-12-15'::date, '2026-12-17'::date, '2026-12-16'::date, '2026-12-14'::date,
             true) $$,
  'T1 sees A1''s latest date per table (and his latest check-in write)'
);

select results_eq(
  $$ select count(*)::int from public.athlete_last_activity
     where athlete_id in (tests.user_id('b1'), tests.user_id('x')) $$,
  $$ values (0) $$,
  'T1 sees no activity of B1 or X'
);

select tests.authenticate_as(tests.user_id('b1'));

select results_eq(
  $$ select athlete_id, last_daily_on from public.athlete_last_activity $$,
  $$ values (tests.user_id('b1'), '2026-12-17'::date) $$,
  'B1 sees only his own activity'
);

select * from finish();

rollback;
