-- Local-only test data for the trainer review screens (step 11): a few weeks
-- of athlete A1's logs, written by trainer T1's plans. Synthetic numbers.
-- Never run against the hosted project (it relies on the local seed's
-- `tests` helpers and fixture users).
--
-- Run by hand after `npm run db:reset`:
--   docker exec -i supabase_db_fitnessapp psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < scripts/dev-review-data.sql
--
-- Dates are relative to today, so A1 always has recent activity: his block
-- started 3 weeks before this week's Monday; he trained both days of each
-- past week; he logged daily metrics and meals for the last days; he sent
-- check-ins about the last two weeks (both new for T1), and has three
-- measurements. His athlete profile (sex, height) is left empty so the body
-- fat appears only once the trainer fills it in.

do $$
declare
  t1 uuid := tests.user_id('t1');
  a1 uuid := tests.user_id('a1');
  this_monday date := date_trunc('week', current_date)::date;
  block_start date := date_trunc('week', current_date)::date - 21;
  mesocycle uuid := gen_random_uuid();
  day_upper uuid := gen_random_uuid();
  day_lower uuid := gen_random_uuid();
  ex_press uuid := gen_random_uuid();
  ex_row uuid := gen_random_uuid();
  ex_squat uuid := gen_random_uuid();
  de_press uuid := gen_random_uuid();
  de_row uuid := gen_random_uuid();
  de_squat uuid := gen_random_uuid();
  prescription uuid;
  food_oats uuid := gen_random_uuid();
  food_whites uuid := gen_random_uuid();
  food_rice uuid := gen_random_uuid();
  plan uuid := gen_random_uuid();
  meal_breakfast uuid := gen_random_uuid();
  meal_intra uuid := gen_random_uuid();
  option_b1 uuid := gen_random_uuid();
  option_b2 uuid := gen_random_uuid();
  option_i1 uuid := gen_random_uuid();
  session uuid;
  week integer;
  day_offset integer;
  de uuid;
  set_no integer;
  d date;
begin
  if t1 is null or a1 is null then
    raise exception 'run npm run db:reset first: the seed fixtures are missing';
  end if;

  -- Library -----------------------------------------------------------------
  insert into public.exercises (id, trainer_id, name)
  values (ex_press, t1, 'Press banca (prueba)'),
         (ex_row, t1, 'Remo con barra (prueba)'),
         (ex_squat, t1, 'Sentadilla (prueba)');

  insert into public.foods (id, trainer_id, name, protein_g, carbs_g, fat_g)
  values (food_oats, t1, 'Avena (prueba)', 13, 60, 7),
         (food_whites, t1, 'Claras (prueba)', 11, 0.7, 0.2),
         (food_rice, t1, 'Arroz (prueba)', 7, 78, 1);

  -- Training block ------------------------------------------------------------
  insert into public.mesocycles (id, trainer_id, athlete_id, name, starts_on, status)
  values (mesocycle, t1, a1, 'Bloque de prueba', block_start, 'active');

  insert into public.training_days (id, trainer_id, athlete_id, mesocycle_id, name, position, kind)
  values (day_upper, t1, a1, mesocycle, 'Torso', 1, 'training'),
         (day_lower, t1, a1, mesocycle, 'Pierna', 2, 'training');

  insert into public.day_exercises (id, trainer_id, athlete_id, training_day_id, exercise_id, position)
  values (de_press, t1, a1, day_upper, ex_press, 1),
         (de_row, t1, a1, day_upper, ex_row, 2),
         (de_squat, t1, a1, day_lower, ex_squat, 1);

  foreach de in array array[de_press, de_row, de_squat] loop
    prescription := gen_random_uuid();
    insert into public.exercise_prescriptions (id, trainer_id, athlete_id, day_exercise_id, from_week)
    values (prescription, t1, a1, de, 1);
    insert into public.prescribed_sets (
      trainer_id, athlete_id, exercise_prescription_id, set_number,
      target_reps_min, target_reps_max, target_effort, target_rir_min, target_rir_max
    )
    select t1, a1, prescription, n, 6, 8, 'rir', 1, 2 from generate_series(1, 3) n;
  end loop;

  -- Sessions and sets: weeks 1–3, both days, done; heavier each week.
  for week in 1..3 loop
    for day_offset in 0..1 loop
      session := gen_random_uuid();
      insert into public.training_sessions (
        id, athlete_id, training_day_id, program_week, performed_on, completed_at, notes
      )
      values (
        session, a1, case day_offset when 0 then day_upper else day_lower end, week,
        block_start + (week - 1) * 7 + 1 + day_offset * 2,
        (block_start + (week - 1) * 7 + 1 + day_offset * 2)::timestamptz + interval '19 hours',
        case when week = 3 and day_offset = 0 then 'Buena sesión' end
      );
      foreach de in array case day_offset
        when 0 then array[de_press, de_row] else array[de_squat] end loop
        for set_no in 1..3 loop
          insert into public.set_logs (
            athlete_id, training_session_id, training_day_id, day_exercise_id,
            set_number, reps, weight_kg
          )
          values (
            a1, session, case day_offset when 0 then day_upper else day_lower end, de,
            set_no, 9 - set_no, 50 + week * 2.5 + case de when de_squat then 30 else 0 end
          );
        end loop;
      end loop;
    end loop;
  end loop;

  -- Meal plan, targets and logs -------------------------------------------------
  insert into public.meal_plans (id, trainer_id, athlete_id, name, status)
  values (plan, t1, a1, 'Plan de prueba', 'active');

  insert into public.meals (id, trainer_id, athlete_id, meal_plan_id, name, position, day_type)
  values (meal_breakfast, t1, a1, plan, 'Desayuno', 1, 'all'),
         (meal_intra, t1, a1, plan, 'Intraentreno', 2, 'training');

  insert into public.meal_options (id, trainer_id, athlete_id, meal_id, position)
  values (option_b1, t1, a1, meal_breakfast, 1),
         (option_b2, t1, a1, meal_breakfast, 2),
         (option_i1, t1, a1, meal_intra, 1);

  insert into public.meal_option_items (
    trainer_id, athlete_id, meal_option_id, food_id, position, amount, amount_unit
  )
  values (t1, a1, option_b1, food_oats, 1, 80, 'g'),
         (t1, a1, option_b1, food_whites, 2, 200, 'g'),
         (t1, a1, option_b2, food_rice, 1, 70, 'g'),
         (t1, a1, option_i1, food_rice, 1, 50, 'g');

  insert into public.macro_targets (
    trainer_id, athlete_id, effective_on, day_type, protein_g, carbs_g, fat_g
  )
  values (t1, a1, block_start, 'training', 160, 320, 70),
         (t1, a1, block_start, 'rest', 160, 250, 75);

  for day_offset in 1..10 loop
    d := current_date - day_offset;
    insert into public.meal_logs (athlete_id, meal_id, logged_on, meal_option_id)
    values (a1, meal_breakfast, d, case when day_offset % 3 = 0 then option_b2 else option_b1 end);
  end loop;

  -- Daily metrics: the last 20 days -------------------------------------------
  for day_offset in 1..20 loop
    insert into public.daily_metrics (
      athlete_id, recorded_on, fasted_weight_kg, steps, sleep_minutes, stress
    )
    values (
      a1, current_date - day_offset,
      round((80 + day_offset * 0.05 + (day_offset % 3) * 0.1)::numeric, 2),
      8000 + (day_offset % 5) * 500, 420 + (day_offset % 4) * 15, 3 + day_offset % 4
    );
  end loop;

  -- Check-ins about the last two weeks ------------------------------------------
  insert into public.weekly_checkins (
    athlete_id, week_starts_on, training_adherence, recovery, can_progress, energy,
    motivation, training_notes, diet_adherence, satiety, diet_satisfaction, diet_notes,
    sleep_quality, message_to_trainer
  )
  values
    (a1, this_monday - 14, 'gt_80', 'good', 'yes_some', 'high', 'high',
     'Sin molestias.', '100', 3, 'high', null, 'good', 'Todo bien esta semana.'),
    (a1, this_monday - 7, '100', 'slight_soreness', 'yes_most', 'medium', 'very_high',
     'La pierna cuesta.', 'gt_80', 4, 'medium', 'Un día comí fuera.', 'fair',
     '¿Podemos subir los hidratos?');

  -- Measurements ------------------------------------------------------------
  insert into public.body_measurements (
    athlete_id, measured_on, chest_cm, biceps_left_cm, biceps_right_cm, navel_cm,
    hip_cm, neck_cm, quad_left_cm, quad_right_cm
  )
  values
    (a1, this_monday - 28, 100.0, 36.0, 36.5, 86.0, 90.0, 38.0, 58.0, 58.5),
    (a1, this_monday - 14, 100.5, 36.2, 36.6, 85.2, 89.5, 38.0, 58.4, 58.8),
    (a1, this_monday - 1, 101.0, 36.5, 37.0, 84.5, 89.0, 38.2, 58.9, 59.0);
end;
$$;
