-- Step 6 (workout builder): the three multi-row writes of the builder, each
-- one transaction (docs/superpowers/specs/2026-12-17-workout-builder-design.md,
-- "Database"; docs/schema-v1.md D4, D5, §11).
--
--   * copy_mesocycle()     deep-copies a mesocycle: template → athlete, an
--                          athlete's block → his next one, anything → template;
--   * save_prescription()  writes the sets of one week's version of a day
--                          exercise, with "only this week";
--   * activate_mesocycle() swaps an athlete's active mesocycle.
--
-- All three are security invoker: they run as the caller, so RLS and the
-- composite FKs of the training plan tables (D3, D4) keep deciding what he may
-- read and write. They only work on rows that carry the caller's trainer_id;
-- anything else is reported as not_found. Refusals raise a stable code as the
-- message (like accept_invitation()): not_found, invalid_request. Errors from
-- the tables (RLS, checks, FKs) are raised as they are.
--
-- Every other builder write (names, positions, notes, library rows) is a plain
-- table write from the app.

-- ===========================================================================
-- copy_mesocycle
-- ===========================================================================

create function public.copy_mesocycle(
  source_id uuid,
  target_athlete_id uuid,
  new_name text,
  new_starts_on date
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  source public.mesocycles%rowtype;
  copy_id uuid;
begin
  if source_id is null then
    raise exception 'invalid_request';
  end if;

  -- A template has no start date. An athlete's block starts on a Monday (D6),
  -- or has no start date yet (a draft).
  if target_athlete_id is null then
    if new_starts_on is not null then
      raise exception 'invalid_request';
    end if;
  elsif new_starts_on is not null and extract(isodow from new_starts_on) <> 1 then
    raise exception 'invalid_request';
  end if;

  -- The source must be visible to the caller (RLS) and his own: the copy
  -- carries his trainer_id, and its lineage FK (copied_from_id, trainer_id)
  -- only accepts a source of the same trainer.
  select m.*
  into source
  from public.mesocycles m
  where m.id = source_id
    and m.trainer_id = caller_id;

  if source.id is null then
    raise exception 'not_found';
  end if;

  -- The insert policy refuses an athlete who is not one of the caller's
  -- active athletes (42501).
  insert into public.mesocycles (trainer_id, athlete_id, name, starts_on, status, copied_from_id)
  values (caller_id, target_athlete_id, coalesce(new_name, source.name), new_starts_on, 'draft', source.id)
  returning id into copy_id;

  -- The whole tree in one statement. Each src_* CTE maps the old ids of a
  -- level to new ones (a CTE is evaluated once, so the ids are stable); the
  -- FK checks run at the end of the statement, after every level is inserted.
  with src_days as (
    select d.id as old_id, gen_random_uuid() as new_row_id, d.name, d.position, d.kind
    from public.training_days d
    where d.mesocycle_id = source.id
  ),
  ins_days as (
    insert into public.training_days (id, trainer_id, athlete_id, mesocycle_id, name, position, kind)
    select sd.new_row_id, caller_id, target_athlete_id, copy_id, sd.name, sd.position, sd.kind
    from src_days sd
  ),
  src_exercises as (
    select de.id as old_id, gen_random_uuid() as new_row_id, sd.new_row_id as parent_id,
           de.exercise_id, de.position, de.notes
    from public.day_exercises de
    join src_days sd on sd.old_id = de.training_day_id
  ),
  ins_exercises as (
    insert into public.day_exercises (
      id, trainer_id, athlete_id, training_day_id, exercise_id, position, notes
    )
    select se.new_row_id, caller_id, target_athlete_id, se.parent_id,
           se.exercise_id, se.position, se.notes
    from src_exercises se
  ),
  src_prescriptions as (
    select ep.id as old_id, gen_random_uuid() as new_row_id, se.new_row_id as parent_id,
           ep.from_week
    from public.exercise_prescriptions ep
    join src_exercises se on se.old_id = ep.day_exercise_id
  ),
  ins_prescriptions as (
    insert into public.exercise_prescriptions (id, trainer_id, athlete_id, day_exercise_id, from_week)
    select sp.new_row_id, caller_id, target_athlete_id, sp.parent_id, sp.from_week
    from src_prescriptions sp
  )
  insert into public.prescribed_sets (
    trainer_id, athlete_id, exercise_prescription_id, set_number, target_reps_min,
    target_reps_max, is_per_side, target_effort, target_rir_min, target_rir_max, technique, notes
  )
  select caller_id, target_athlete_id, sp.new_row_id, ps.set_number, ps.target_reps_min,
         ps.target_reps_max, ps.is_per_side, ps.target_effort, ps.target_rir_min,
         ps.target_rir_max, ps.technique, ps.notes
  from public.prescribed_sets ps
  join src_prescriptions sp on sp.old_id = ps.exercise_prescription_id;

  return copy_id;
end;
$$;

comment on function public.copy_mesocycle(uuid, uuid, text, date) is
  'Deep-copies one of the caller''s mesocycles (days, day exercises, every prescription version and its sets) into a new draft mesocycle of his, for target_athlete_id (null makes a template), with copied_from_id = source_id. new_name null keeps the source''s name. new_starts_on must be null for a template, and a Monday or null for an athlete. Returns the new mesocycle''s id. Errors are stable codes in the message: not_found (no such mesocycle of the caller), invalid_request; RLS refuses an athlete who is not his.';

revoke all on function public.copy_mesocycle(uuid, uuid, text, date) from public, anon;
grant execute on function public.copy_mesocycle(uuid, uuid, text, date) to authenticated;

-- ===========================================================================
-- save_prescription
-- ===========================================================================

create function public.save_prescription(
  p_day_exercise_id uuid,
  p_week smallint,
  p_sets jsonb,
  p_only_this_week boolean
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  target public.day_exercises%rowtype;
  version_id uuid;
  restore_from_id uuid;
  next_version_id uuid;
begin
  if p_day_exercise_id is null or p_week is null or p_week < 1
     or p_only_this_week is null or p_sets is null then
    raise exception 'invalid_request';
  end if;

  if jsonb_typeof(p_sets) <> 'array' then
    raise exception 'invalid_request';
  end if;

  if jsonb_array_length(p_sets) = 0
     or exists (select 1 from jsonb_array_elements(p_sets) e where jsonb_typeof(e) <> 'object') then
    raise exception 'invalid_request';
  end if;

  -- The row lock makes two saves of the same exercise wait for each other.
  select de.*
  into target
  from public.day_exercises de
  where de.id = p_day_exercise_id
    and de.trainer_id = caller_id
  for update;

  if target.id is null then
    raise exception 'not_found';
  end if;

  -- Only this week (D5, §11): week p_week + 1 must keep the sets it had
  -- before this save. If it has its own version there is nothing to do;
  -- otherwise it gets a version with the sets of the version in effect for it
  -- now (the latest from_week <= p_week), copied before week p_week changes.
  if p_only_this_week and not exists (
    select 1
    from public.exercise_prescriptions ep
    where ep.day_exercise_id = target.id
      and ep.from_week = p_week + 1
  ) then
    select ep.id
    into restore_from_id
    from public.exercise_prescriptions ep
    where ep.day_exercise_id = target.id
      and ep.from_week <= p_week
    order by ep.from_week desc
    limit 1;

    -- No earlier version: week p_week + 1 had no sets, and a version can't
    -- be empty.
    if restore_from_id is null then
      raise exception 'invalid_request';
    end if;

    insert into public.exercise_prescriptions (trainer_id, athlete_id, day_exercise_id, from_week)
    values (target.trainer_id, target.athlete_id, target.id, p_week + 1)
    returning id into next_version_id;

    insert into public.prescribed_sets (
      trainer_id, athlete_id, exercise_prescription_id, set_number, target_reps_min,
      target_reps_max, is_per_side, target_effort, target_rir_min, target_rir_max, technique, notes
    )
    select target.trainer_id, target.athlete_id, next_version_id, ps.set_number,
           ps.target_reps_min, ps.target_reps_max, ps.is_per_side, ps.target_effort,
           ps.target_rir_min, ps.target_rir_max, ps.technique, ps.notes
    from public.prescribed_sets ps
    where ps.exercise_prescription_id = restore_from_id;
  end if;

  -- Version p_week: created if missing, its sets replaced otherwise.
  select ep.id
  into version_id
  from public.exercise_prescriptions ep
  where ep.day_exercise_id = target.id
    and ep.from_week = p_week;

  if version_id is null then
    insert into public.exercise_prescriptions (trainer_id, athlete_id, day_exercise_id, from_week)
    values (target.trainer_id, target.athlete_id, target.id, p_week)
    returning id into version_id;
  else
    delete from public.prescribed_sets ps
    where ps.exercise_prescription_id = version_id;
  end if;

  -- set_number is the position in the array. The table checks validate
  -- every set; one invalid set rolls the whole call back.
  insert into public.prescribed_sets (
    trainer_id, athlete_id, exercise_prescription_id, set_number, target_reps_min,
    target_reps_max, is_per_side, target_effort, target_rir_min, target_rir_max, technique, notes
  )
  select target.trainer_id, target.athlete_id, version_id, e.n,
         (e.item ->> 'target_reps_min')::smallint,
         (e.item ->> 'target_reps_max')::smallint,
         coalesce((e.item ->> 'is_per_side')::boolean, false),
         e.item ->> 'target_effort',
         (e.item ->> 'target_rir_min')::smallint,
         (e.item ->> 'target_rir_max')::smallint,
         e.item ->> 'technique',
         e.item ->> 'notes'
  from jsonb_array_elements(p_sets) with ordinality as e(item, n);

  return version_id;
end;
$$;

comment on function public.save_prescription(uuid, smallint, jsonb, boolean) is
  'Writes the sets of the version of one of the caller''s day exercises that starts at program week p_week (D5): creates the version if missing, replaces its sets otherwise. p_sets is a non-empty array of {target_reps_min, target_reps_max, is_per_side, target_effort, target_rir_min, target_rir_max, technique, notes}; set_number is the array position. With p_only_this_week, when week p_week + 1 has no version, it first gets one with the sets that were in effect for it. Returns the id of the week p_week version. Errors are stable codes in the message: not_found (no such day exercise of the caller), invalid_request; the table checks reject an invalid set.';

revoke all on function public.save_prescription(uuid, smallint, jsonb, boolean) from public, anon;
grant execute on function public.save_prescription(uuid, smallint, jsonb, boolean) to authenticated;

-- ===========================================================================
-- activate_mesocycle
-- ===========================================================================

create function public.activate_mesocycle(p_mesocycle_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  target public.mesocycles%rowtype;
begin
  if p_mesocycle_id is null then
    raise exception 'invalid_request';
  end if;

  select m.*
  into target
  from public.mesocycles m
  where m.id = p_mesocycle_id
    and m.trainer_id = caller_id
  for update;

  if target.id is null then
    raise exception 'not_found';
  end if;

  -- Only an athlete's mesocycle with a start date can be active.
  if target.athlete_id is null or target.starts_on is null then
    raise exception 'invalid_request';
  end if;

  if target.status = 'active' then
    return;
  end if;

  -- One active mesocycle per athlete: archive the current one first.
  update public.mesocycles m
  set status = 'archived'
  where m.athlete_id = target.athlete_id
    and m.status = 'active'
    and m.id <> target.id;

  update public.mesocycles m
  set status = 'active'
  where m.id = target.id;
end;
$$;

comment on function public.activate_mesocycle(uuid) is
  'Makes one of the caller''s athlete mesocycles (with a start date) the athlete''s active one: archives his current active mesocycle, if any, then activates this one. A no-op if it is already active. Errors are stable codes in the message: not_found (no such mesocycle of the caller), invalid_request (a template, or no start date).';

revoke all on function public.activate_mesocycle(uuid) from public, anon;
grant execute on function public.activate_mesocycle(uuid) to authenticated;
