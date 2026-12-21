-- The upserts the offline outbox sends for the Check-in tab (step 10,
-- docs/schema-v1.md D12): weekly_checkins on (athlete_id, week_starts_on)
-- and body_measurements on (athlete_id, measured_on), with no id (the
-- server default creates it) and only the changed fields, so a second
-- write updates the same row and keeps the fields it did not send.
-- Fixtures (supabase/seed.sql): t1 (self-linked trainer) with a1.
-- 2026-12-07 is a Monday.

begin;

select plan(8);

select tests.authenticate_as(tests.user_id('a1'));

-- ---------------------------------------------------------------------------
-- weekly_checkins
-- ---------------------------------------------------------------------------

select lives_ok(
  $$ insert into public.weekly_checkins (athlete_id, week_starts_on, energy, satiety)
     values (tests.user_id('a1'), '2026-12-07', 'high', 3)
     on conflict (athlete_id, week_starts_on)
     do update set energy = excluded.energy, satiety = excluded.satiety $$,
  'A1 can send his check-in as an upsert on (athlete_id, week_starts_on)'
);

select lives_ok(
  $$ insert into public.weekly_checkins (athlete_id, week_starts_on, energy, message_to_trainer)
     values (tests.user_id('a1'), '2026-12-07', 'low', 'Semana dura')
     on conflict (athlete_id, week_starts_on)
     do update set energy = excluded.energy, message_to_trainer = excluded.message_to_trainer $$,
  'A1 can send changes to the same check-in (another device, or "Guardar cambios")'
);

select results_eq(
  $$ select energy, satiety, message_to_trainer from public.weekly_checkins
     where athlete_id = tests.user_id('a1') and week_starts_on = '2026-12-07' $$,
  $$ values ('low'::text, 3::smallint, 'Semana dura'::text) $$,
  'one row: the changed fields updated, the satiety it did not send kept'
);

select is(
  (select count(*)::int from public.weekly_checkins where athlete_id = tests.user_id('a1')),
  1,
  'the second upsert created no duplicate'
);

-- ---------------------------------------------------------------------------
-- body_measurements
-- ---------------------------------------------------------------------------

select lives_ok(
  $$ insert into public.body_measurements (athlete_id, measured_on, navel_cm, neck_cm)
     values (tests.user_id('a1'), '2026-12-08', 85.5, 38)
     on conflict (athlete_id, measured_on)
     do update set navel_cm = excluded.navel_cm, neck_cm = excluded.neck_cm $$,
  'A1 can save his measurements as an upsert on (athlete_id, measured_on)'
);

select lives_ok(
  $$ insert into public.body_measurements (athlete_id, measured_on, neck_cm, chest_cm)
     values (tests.user_id('a1'), '2026-12-08', null, 101)
     on conflict (athlete_id, measured_on)
     do update set neck_cm = excluded.neck_cm, chest_cm = excluded.chest_cm $$,
  'A1 can change and clear fields of the same date'
);

select results_eq(
  $$ select navel_cm, neck_cm, chest_cm from public.body_measurements
     where athlete_id = tests.user_id('a1') and measured_on = '2026-12-08' $$,
  $$ values (85.5::numeric, null::numeric, 101.0::numeric) $$,
  'one row: chest set, neck cleared, the navel it did not send kept'
);

select isnt_empty(
  $$ delete from public.body_measurements
     where athlete_id = tests.user_id('a1') and measured_on = '2026-12-08'
     returning id $$,
  'A1 can delete a date''s measurements by natural key ("Borrar")'
);

select * from finish();

rollback;
