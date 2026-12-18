-- Step 7 (meal builder): docs/superpowers/specs/2026-12-17-meal-builder-design.md,
-- docs/schema-v1.md D9, D10.
--
--   * meals loses its typed targets: a meal's target is the macros of its
--     first option, computed (D9, revised 2026-12-17). The hosted tables are
--     empty, so no data is lost.
--   * food_swaps gets factor_max: a swap factor can be a range (D10).
--   * Three multi-row writes of the builder, each one transaction:
--       copy_meal_plan()        deep-copies a plan to one of the trainer's
--                               athletes (the same athlete or another);
--       activate_meal_plan()    swaps an athlete's active meal plan;
--       duplicate_meal_option() copies an option and its items right after it.
--
-- The functions are security invoker, like the step 6 builder functions: RLS
-- and the composite FKs of the nutrition tables (D3) keep deciding what the
-- caller may read and write. They only work on rows that carry the caller's
-- trainer_id; anything else is reported as not_found. Refusals raise a stable
-- code as the message: not_found, invalid_request. Errors from the tables
-- (RLS, checks, FKs) are raised as they are.
--
-- Display order, at every level of a plan (meals, options, items), is
-- position, then created_at, then id: positions may tie (the default is 0).
-- Option 1 of a meal, whose macros are the meal's target, is the first in
-- that order. A copy writes positions 0, 1, 2… in that order, so the copy
-- shows the same order although its rows share one created_at.

-- ===========================================================================
-- meals: no typed targets
-- ===========================================================================

alter table public.meals
  drop column target_protein_g,
  drop column target_carbs_g,
  drop column target_fat_g;

comment on table public.meals is
  'A meal of a meal plan. Its target is the macros of its first option (lowest position, then created_at), computed and never stored (D9). kcal is never stored (4P + 4C + 9F).';

-- ===========================================================================
-- food_swaps: factor ranges
-- ===========================================================================

alter table public.food_swaps
  add column factor_max numeric(6, 3),
  add constraint food_swaps_factor_range_check
    check (factor_max is null or factor_max >= factor);

comment on column public.food_swaps.factor is
  'Multiplier applied to the grams of the original food: the minimum of a range, or the only factor. 1 means equivalent.';
comment on column public.food_swaps.factor_max is
  'Upper end of the factor range ("120–130 g"), at least factor. Null when the swap has a single factor.';

-- ===========================================================================
-- copy_meal_plan
-- ===========================================================================

create function public.copy_meal_plan(
  p_source_id uuid,
  p_target_athlete_id uuid,
  p_new_name text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  source public.meal_plans%rowtype;
  copy_id uuid;
begin
  if p_source_id is null or p_target_athlete_id is null then
    raise exception 'invalid_request';
  end if;

  -- The source must be visible to the caller (RLS) and his own: the copy
  -- keeps the source's trainer, and its lineage FK (copied_from_id,
  -- trainer_id) only accepts a source of the same trainer.
  select p.*
  into source
  from public.meal_plans p
  where p.id = p_source_id
    and p.trainer_id = caller_id;

  if source.id is null then
    raise exception 'not_found';
  end if;

  -- The insert policy refuses an athlete who is not one of the caller's
  -- active athletes (42501).
  insert into public.meal_plans (trainer_id, athlete_id, name, status, guidelines, copied_from_id)
  values (source.trainer_id, p_target_athlete_id, coalesce(p_new_name, source.name), 'draft',
          source.guidelines, source.id)
  returning id into copy_id;

  -- The whole tree in one statement. Each src_* CTE maps the old ids of a
  -- level to new ones (a CTE is evaluated once, so the ids are stable); the
  -- FK checks run at the end of the statement. Positions are rewritten as
  -- the display order (see the header).
  with src_meals as (
    select m.id as old_id, gen_random_uuid() as new_row_id, m.name, m.day_type, m.notes,
           (row_number() over (order by m.position, m.created_at, m.id) - 1)::smallint as new_position
    from public.meals m
    where m.meal_plan_id = source.id
  ),
  ins_meals as (
    insert into public.meals (id, trainer_id, athlete_id, meal_plan_id, name, position, day_type, notes)
    select sm.new_row_id, source.trainer_id, p_target_athlete_id, copy_id, sm.name,
           sm.new_position, sm.day_type, sm.notes
    from src_meals sm
  ),
  src_options as (
    select o.id as old_id, gen_random_uuid() as new_row_id, sm.new_row_id as parent_id,
           o.label, o.notes,
           (row_number() over (partition by o.meal_id order by o.position, o.created_at, o.id) - 1)::smallint
             as new_position
    from public.meal_options o
    join src_meals sm on sm.old_id = o.meal_id
  ),
  ins_options as (
    insert into public.meal_options (id, trainer_id, athlete_id, meal_id, position, label, notes)
    select so.new_row_id, source.trainer_id, p_target_athlete_id, so.parent_id,
           so.new_position, so.label, so.notes
    from src_options so
  )
  insert into public.meal_option_items (
    trainer_id, athlete_id, meal_option_id, food_id, position, amount, amount_unit
  )
  select source.trainer_id, p_target_athlete_id, so.new_row_id, i.food_id,
         (row_number() over (partition by i.meal_option_id order by i.position, i.created_at, i.id) - 1)::smallint,
         i.amount, i.amount_unit
  from public.meal_option_items i
  join src_options so on so.old_id = i.meal_option_id;

  return copy_id;
end;
$$;

comment on function public.copy_meal_plan(uuid, uuid, text) is
  'Deep-copies one of the caller''s meal plans (meals, options, items, archived foods included) into a new draft plan for p_target_athlete_id (one of his active athletes, the same athlete included), with copied_from_id = p_source_id and the source''s guidelines. p_new_name null keeps the source''s name. Positions are rewritten in display order (position, created_at, id). Returns the new plan''s id. Errors are stable codes in the message: not_found (no such plan of the caller), invalid_request; RLS refuses an athlete who is not his.';

revoke all on function public.copy_meal_plan(uuid, uuid, text) from public, anon;
grant execute on function public.copy_meal_plan(uuid, uuid, text) to authenticated;

-- ===========================================================================
-- activate_meal_plan
-- ===========================================================================

create function public.activate_meal_plan(p_meal_plan_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  plan_athlete_id uuid;
  target public.meal_plans%rowtype;
begin
  if p_meal_plan_id is null then
    raise exception 'invalid_request';
  end if;

  select p.athlete_id
  into plan_athlete_id
  from public.meal_plans p
  where p.id = p_meal_plan_id
    and p.trainer_id = caller_id;

  if plan_athlete_id is null then
    raise exception 'not_found';
  end if;

  -- Lock every plan of this athlete from this trainer, in id order, before
  -- reading the status: two activations for the same athlete then run one
  -- after the other (the second sees the first's result) instead of both
  -- archiving the old plan and one failing on the one-active index.
  perform 1
  from public.meal_plans p
  where p.athlete_id = plan_athlete_id
    and p.trainer_id = caller_id
  order by p.id
  for update;

  select p.*
  into target
  from public.meal_plans p
  where p.id = p_meal_plan_id
    and p.trainer_id = caller_id;

  if target.id is null then
    raise exception 'not_found';
  end if;

  if target.status = 'active' then
    return;
  end if;

  -- One active meal plan per athlete: archive his current one from this
  -- trainer first. Another trainer's active plan is not his to archive; the
  -- one-active index then refuses the activation (23505).
  update public.meal_plans p
  set status = 'archived'
  where p.athlete_id = target.athlete_id
    and p.trainer_id = target.trainer_id
    and p.status = 'active'
    and p.id <> target.id;

  update public.meal_plans p
  set status = 'active'
  where p.id = target.id;
end;
$$;

comment on function public.activate_meal_plan(uuid) is
  'Makes one of the caller''s meal plans (draft or archived) the athlete''s active one: archives the athlete''s current active plan from the same trainer, if any, then activates this one. It first locks all of that athlete''s plans from the trainer (in id order), so concurrent activations run one after the other. A no-op if it is already active. Errors are stable codes in the message: not_found (no such plan of the caller), invalid_request.';

revoke all on function public.activate_meal_plan(uuid) from public, anon;
grant execute on function public.activate_meal_plan(uuid) to authenticated;

-- ===========================================================================
-- duplicate_meal_option
-- ===========================================================================

create function public.duplicate_meal_option(p_meal_option_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  source public.meal_options%rowtype;
  source_rank smallint;
  copy_id uuid;
begin
  if p_meal_option_id is null then
    raise exception 'invalid_request';
  end if;

  select o.*
  into source
  from public.meal_options o
  where o.id = p_meal_option_id
    and o.trainer_id = caller_id;

  if source.id is null then
    raise exception 'not_found';
  end if;

  -- Locking the meal makes two duplications in the same meal wait for each
  -- other, so the renumbering below sees every option. "No key update" is
  -- enough (the meal itself is not changed) and does not block inserts of
  -- rows that reference it.
  perform 1
  from public.meals m
  where m.id = source.meal_id
  for no key update;

  -- The source's place in display order (0-based).
  select r.rank
  into source_rank
  from (
    select o.id, (row_number() over (order by o.position, o.created_at, o.id) - 1)::smallint as rank
    from public.meal_options o
    where o.meal_id = source.meal_id
  ) r
  where r.id = source.id;

  -- Renumber the meal's options 0, 1, 2… in display order, leaving a gap
  -- right after the source. Only rows whose position changes are written.
  update public.meal_options o
  set position = r.new_position
  from (
    select x.id,
           (case when x.rank <= source_rank then x.rank else x.rank + 1 end)::smallint as new_position
    from (
      select o2.id, (row_number() over (order by o2.position, o2.created_at, o2.id) - 1)::smallint as rank
      from public.meal_options o2
      where o2.meal_id = source.meal_id
    ) x
  ) r
  where o.id = r.id
    and o.position <> r.new_position;

  insert into public.meal_options (trainer_id, athlete_id, meal_id, position, label, notes)
  values (source.trainer_id, source.athlete_id, source.meal_id, source_rank + 1,
          source.label, source.notes)
  returning id into copy_id;

  insert into public.meal_option_items (
    trainer_id, athlete_id, meal_option_id, food_id, position, amount, amount_unit
  )
  select i.trainer_id, i.athlete_id, copy_id, i.food_id,
         (row_number() over (order by i.position, i.created_at, i.id) - 1)::smallint,
         i.amount, i.amount_unit
  from public.meal_option_items i
  where i.meal_option_id = source.id;

  return copy_id;
end;
$$;

comment on function public.duplicate_meal_option(uuid) is
  'Copies one of the caller''s meal options (label, notes, items) into the same meal, right after the source: the meal''s options are renumbered 0, 1, 2… in display order (position, created_at, id), and the copy''s items are numbered the same way. Returns the new option''s id. Errors are stable codes in the message: not_found (no such option of the caller), invalid_request.';

revoke all on function public.duplicate_meal_option(uuid) from public, anon;
grant execute on function public.duplicate_meal_option(uuid) to authenticated;
