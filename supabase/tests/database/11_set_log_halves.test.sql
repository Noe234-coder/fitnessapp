-- Half reps and a note per logged set (migration set_log_halves_and_notes,
-- step 8), and the upsert on the natural key that the offline outbox sends
-- (docs/schema-v1.md D12).
-- Fixtures (supabase/seed.sql): t1 (self-linked trainer) with a1.
--
-- Row ids: 00000000-0000-0000-0000-00000000b1<kind><n>: kind 0 exercise,
-- 1 mesocycle, 2 training day, 3 day exercise, 4 session, 5 set log.
-- 2026-12-07 is a Monday.

begin;

select plan(15);

insert into public.exercises (id, trainer_id, name)
values ('00000000-0000-0000-0000-00000000b101', tests.user_id('t1'), 'Press inclinado');

insert into public.mesocycles (id, trainer_id, athlete_id, name, starts_on, status)
values ('00000000-0000-0000-0000-00000000b111', tests.user_id('t1'), tests.user_id('a1'),
        'Bloque de A1', '2026-12-07', 'active');

insert into public.training_days (id, trainer_id, athlete_id, mesocycle_id, name, position, kind)
values ('00000000-0000-0000-0000-00000000b121', tests.user_id('t1'), tests.user_id('a1'),
        '00000000-0000-0000-0000-00000000b111', 'Torso', 1, 'training');

insert into public.day_exercises (id, trainer_id, athlete_id, training_day_id, exercise_id, position)
values ('00000000-0000-0000-0000-00000000b131', tests.user_id('t1'), tests.user_id('a1'),
        '00000000-0000-0000-0000-00000000b121', '00000000-0000-0000-0000-00000000b101', 1);

-- ---------------------------------------------------------------------------
-- Columns and constraints
-- ---------------------------------------------------------------------------

select col_type_is('public', 'set_logs', 'reps', 'numeric(4,1)', 'set_logs.reps is numeric(4,1)');

select col_type_is('public', 'set_logs', 'note', 'text', 'set_logs.note is text');

select col_is_null('public', 'set_logs', 'note', 'set_logs.note is nullable');

select ok(
  col_description('public.set_logs'::regclass,
    (select attnum from pg_attribute
     where attrelid = 'public.set_logs'::regclass and attname = 'note')) is not null,
  'set_logs.note has a comment'
);

-- ---------------------------------------------------------------------------
-- A1 logs through the outbox's upsert
-- ---------------------------------------------------------------------------

select tests.authenticate_as(tests.user_id('a1'));

select lives_ok(
  $$ insert into public.training_sessions (id, athlete_id, training_day_id, program_week, performed_on)
     values ('00000000-0000-0000-0000-00000000b141', tests.user_id('a1'),
             '00000000-0000-0000-0000-00000000b121', 1, '2026-12-08')
     on conflict (training_day_id, program_week)
     do update set performed_on = excluded.performed_on $$,
  'A1 can upsert a session on its natural key'
);

select lives_ok(
  $$ insert into public.set_logs (
       id, athlete_id, training_session_id, training_day_id, day_exercise_id, set_number, reps, note
     )
     values ('00000000-0000-0000-0000-00000000b151', tests.user_id('a1'),
             '00000000-0000-0000-0000-00000000b141', '00000000-0000-0000-0000-00000000b121',
             '00000000-0000-0000-0000-00000000b131', 1, 11.5, ' + banda ')
     on conflict (training_session_id, day_exercise_id, set_number)
     do update set reps = excluded.reps, note = excluded.note $$,
  'A1 can upsert a set with 11.5 reps and a note'
);

select lives_ok(
  $$ insert into public.set_logs (
       id, athlete_id, training_session_id, training_day_id, day_exercise_id, set_number, weight_kg
     )
     values ('00000000-0000-0000-0000-00000000b152', tests.user_id('a1'),
             '00000000-0000-0000-0000-00000000b141', '00000000-0000-0000-0000-00000000b121',
             '00000000-0000-0000-0000-00000000b131', 1, 57.5)
     on conflict (training_session_id, day_exercise_id, set_number)
     do update set weight_kg = excluded.weight_kg $$,
  'The same upsert again (another field) updates the row'
);

select results_eq(
  $$ select count(*)::int, min(reps), min(weight_kg), min(note)
     from public.set_logs
     where training_session_id = '00000000-0000-0000-0000-00000000b141' $$,
  $$ values (1, 11.5::numeric, 57.5::numeric, ' + banda '::text) $$,
  'The two upserts left one row with both values and the note'
);

select throws_ok(
  $$ update public.set_logs set reps = 11.3
     where id = '00000000-0000-0000-0000-00000000b151' $$,
  '23514',
  'new row for relation "set_logs" violates check constraint "set_logs_reps_half_check"',
  '11.3 reps are rejected (halves only)'
);

select throws_ok(
  $$ update public.set_logs set reps = -0.5
     where id = '00000000-0000-0000-0000-00000000b151' $$,
  '23514',
  'new row for relation "set_logs" violates check constraint "set_logs_reps_half_check"',
  'negative reps are rejected'
);

select throws_ok(
  $$ update public.set_logs set note = repeat('x', 201)
     where id = '00000000-0000-0000-0000-00000000b151' $$,
  '23514',
  'new row for relation "set_logs" violates check constraint "set_logs_note_check"',
  'a note over 200 characters is rejected'
);

select throws_ok(
  $$ update public.set_logs set note = '   '
     where id = '00000000-0000-0000-0000-00000000b151' $$,
  '23514',
  'new row for relation "set_logs" violates check constraint "set_logs_note_check"',
  'a blank note is rejected (the app sends null)'
);

select isnt_empty(
  $$ update public.set_logs set note = repeat('x', 200), reps = 0
     where id = '00000000-0000-0000-0000-00000000b151' returning id $$,
  'a 200-character note and 0 reps are accepted'
);

-- ---------------------------------------------------------------------------
-- T1 corrects the set
-- ---------------------------------------------------------------------------

select tests.authenticate_as(tests.user_id('t1'));

select isnt_empty(
  $$ update public.set_logs set reps = 9.5
     where id = '00000000-0000-0000-0000-00000000b151' returning id $$,
  'T1 can still correct his athlete''s set, with half reps'
);

-- ---------------------------------------------------------------------------
-- A1 deletes the set by its natural key
-- ---------------------------------------------------------------------------

select tests.authenticate_as(tests.user_id('a1'));

select isnt_empty(
  $$ delete from public.set_logs
     where training_session_id = '00000000-0000-0000-0000-00000000b141'
       and day_exercise_id = '00000000-0000-0000-0000-00000000b131'
       and set_number = 1
     returning id $$,
  'A1 can delete a set by its natural key'
);

select * from finish();

rollback;
