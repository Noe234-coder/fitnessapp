-- Step 11 (docs/superpowers/specs/2026-12-18-trainer-review-design.md): the
-- trainer's "reviewed" mark on his athletes' check-ins, and the last activity
-- per athlete for his athletes list.
--
--   * checkin_reviews: one row per check-in per trainer. A separate table,
--     not a column of weekly_checkins: the athlete may update every column
--     of his check-in, so a reviewed_at there could be reset or forged by
--     him, and the trainer has no update right on it (schema-v1 §5).
--     reviewed_at is set by a trigger to the server's now() on every insert
--     and update: the client never chooses the time.
--   * mark_checkin_reviewed(): how the app marks. It takes the check-in's
--     updated_at the trainer was shown and refuses (checkin_changed) when the
--     athlete has edited it since, so a mark never covers an edit the
--     trainer has not read.
--   * athlete_last_activity: a security_invoker view with the latest date per
--     athlete of each log table, so the list needs one request.

-- ===========================================================================
-- Target of the new composite FK
-- ===========================================================================

alter table public.weekly_checkins
  add constraint weekly_checkins_id_athlete_id_key unique (id, athlete_id);

-- ===========================================================================
-- Trigger function
-- ===========================================================================

create function private.set_reviewed_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.reviewed_at = now();
  return new;
end;
$$;

comment on function private.set_reviewed_at() is
  'Trigger function on checkin_reviews: sets reviewed_at to now() on every insert and update, whatever the client sent.';

revoke all on function private.set_reviewed_at() from public, anon, authenticated;

-- ===========================================================================
-- checkin_reviews
-- ===========================================================================

create table public.checkin_reviews (
  id uuid not null default gen_random_uuid(),
  weekly_checkin_id uuid not null,
  athlete_id uuid not null,
  trainer_id uuid not null,
  reviewed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint checkin_reviews_pkey primary key (id),
  -- One review per check-in per trainer: after a trainer change the new
  -- trainer has his own marks. Also the upsert key of the app.
  constraint checkin_reviews_weekly_checkin_id_trainer_id_key
    unique (weekly_checkin_id, trainer_id),
  -- Composite (D3): the review's athlete is the check-in's athlete. A
  -- deleted check-in takes its reviews.
  constraint checkin_reviews_weekly_checkin_id_athlete_id_fkey
    foreign key (weekly_checkin_id, athlete_id)
    references public.weekly_checkins (id, athlete_id) on delete cascade,
  constraint checkin_reviews_athlete_id_fkey
    foreign key (athlete_id) references public.profiles (id) on delete cascade,
  constraint checkin_reviews_trainer_id_fkey
    foreign key (trainer_id) references public.trainers (profile_id) on delete restrict
);

comment on table public.checkin_reviews is
  'A trainer''s "reviewed" mark on an athlete''s weekly check-in: one row per check-in per trainer. The check-in counts as updated after the review when weekly_checkins.updated_at > reviewed_at. Written by the trainer (upsert on weekly_checkin_id, trainer_id); never deleted by the app.';
comment on column public.checkin_reviews.id is 'Primary key.';
comment on column public.checkin_reviews.weekly_checkin_id is
  'The check-in reviewed. Part of the composite FK; cannot change (trigger).';
comment on column public.checkin_reviews.athlete_id is
  'The athlete of the check-in, copied down (D3). Cannot change (trigger).';
comment on column public.checkin_reviews.trainer_id is
  'The trainer who reviewed it. Cannot change (trigger).';
comment on column public.checkin_reviews.reviewed_at is
  'When the trainer last marked the check-in as reviewed. Set to the server''s now() on every insert and update by the set_reviewed_at trigger, never by the client.';
comment on column public.checkin_reviews.created_at is 'When the row was created.';
comment on column public.checkin_reviews.updated_at is
  'When the row was last written. Set by the set_updated_at trigger, never by the client.';

create index checkin_reviews_weekly_checkin_id_athlete_id_idx
  on public.checkin_reviews (weekly_checkin_id, athlete_id);
create index checkin_reviews_athlete_id_idx on public.checkin_reviews (athlete_id);
create index checkin_reviews_trainer_id_idx on public.checkin_reviews (trainer_id);

alter table public.checkin_reviews enable row level security;

create trigger set_updated_at
  before insert or update on public.checkin_reviews
  for each row execute function private.set_updated_at();

create trigger set_reviewed_at
  before insert or update on public.checkin_reviews
  for each row execute function private.set_reviewed_at();

create trigger reject_ownership_change
  before update on public.checkin_reviews
  for each row
  when (
    old.weekly_checkin_id is distinct from new.weekly_checkin_id
    or old.athlete_id is distinct from new.athlete_id
    or old.trainer_id is distinct from new.trainer_id
  )
  execute function private.reject_log_ownership_change();

revoke all on table public.checkin_reviews from anon, authenticated;
grant select, insert, update on table public.checkin_reviews to authenticated;

create policy "athletes read reviews of own checkins"
  on public.checkin_reviews for select to authenticated
  using (athlete_id = (select auth.uid()));

create policy "trainers read own reviews of their active athletes"
  on public.checkin_reviews for select to authenticated
  using (
    trainer_id = (select auth.uid())
    and athlete_id in (select private.trainer_athlete_ids())
  );

create policy "trainers mark their active athletes' checkins"
  on public.checkin_reviews for insert to authenticated
  with check (
    trainer_id = (select auth.uid())
    and athlete_id in (select private.trainer_athlete_ids())
  );

create policy "trainers update own reviews of their active athletes"
  on public.checkin_reviews for update to authenticated
  using (
    trainer_id = (select auth.uid())
    and athlete_id in (select private.trainer_athlete_ids())
  )
  with check (
    trainer_id = (select auth.uid())
    and athlete_id in (select private.trainer_athlete_ids())
  );

-- ===========================================================================
-- mark_checkin_reviewed
--
-- Security invoker: RLS decides which check-ins the caller can read and
-- whether he may write the review (his active athlete's, in his own name).
-- Refusals raise a stable code as the message, like the builder functions:
-- invalid_request, not_found (not visible to him), checkin_changed (the
-- check-in's updated_at is no longer the one he was shown).
-- ===========================================================================

create function public.mark_checkin_reviewed(
  p_weekly_checkin_id uuid,
  p_seen_updated_at timestamptz
)
returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $$
declare
  checkin_athlete_id uuid;
  checkin_updated_at timestamptz;
  marked_at timestamptz;
begin
  if p_weekly_checkin_id is null or p_seen_updated_at is null then
    raise exception 'invalid_request';
  end if;

  select c.athlete_id, c.updated_at
  into checkin_athlete_id, checkin_updated_at
  from public.weekly_checkins c
  where c.id = p_weekly_checkin_id;

  if not found then
    raise exception 'not_found';
  end if;

  if checkin_updated_at <> p_seen_updated_at then
    raise exception 'checkin_changed';
  end if;

  -- The set_reviewed_at trigger sets reviewed_at on the insert and on the
  -- update of an existing review.
  insert into public.checkin_reviews (weekly_checkin_id, athlete_id, trainer_id)
  values (p_weekly_checkin_id, checkin_athlete_id, (select auth.uid()))
  on conflict (weekly_checkin_id, trainer_id)
  do update set athlete_id = excluded.athlete_id
  returning reviewed_at into marked_at;

  return marked_at;
end;
$$;

comment on function public.mark_checkin_reviewed(uuid, timestamptz) is
  'Marks a check-in as reviewed by the caller (upsert on weekly_checkin_id, trainer_id) and returns reviewed_at, set by the server. p_seen_updated_at is the check-in''s updated_at the trainer was shown: when it differs, raises checkin_changed and writes nothing. Also raises invalid_request and not_found. Security invoker: RLS applies.';

revoke all on function public.mark_checkin_reviewed(uuid, timestamptz) from public, anon;
grant execute on function public.mark_checkin_reviewed(uuid, timestamptz) to authenticated;

-- ===========================================================================
-- athlete_last_activity
-- ===========================================================================

create view public.athlete_last_activity
with (security_invoker = true)
as
with activity as (
  select s.athlete_id, s.performed_on as session_on, null::date as daily_on,
         null::date as meal_on, null::date as measurement_on,
         null::timestamptz as checkin_at
  from public.training_sessions s
  union all
  select d.athlete_id, null, d.recorded_on, null, null, null
  from public.daily_metrics d
  union all
  select m.athlete_id, null, null, m.logged_on, null, null
  from public.meal_logs m
  union all
  select b.athlete_id, null, null, null, b.measured_on, null
  from public.body_measurements b
  union all
  select c.athlete_id, null, null, null, null, c.updated_at
  from public.weekly_checkins c
)
select
  a.athlete_id,
  max(a.session_on) as last_session_on,
  max(a.daily_on) as last_daily_on,
  max(a.meal_on) as last_meal_on,
  max(a.measurement_on) as last_measurement_on,
  max(a.checkin_at) as last_checkin_at
from activity a
group by a.athlete_id;

comment on view public.athlete_last_activity is
  'Latest activity per athlete, for the trainer''s athletes list: the latest date of each log table. security_invoker: the caller''s RLS on the log tables applies. Only athletes with at least one log row appear.';
comment on column public.athlete_last_activity.athlete_id is 'The athlete.';
comment on column public.athlete_last_activity.last_session_on is
  'Latest training_sessions.performed_on.';
comment on column public.athlete_last_activity.last_daily_on is
  'Latest daily_metrics.recorded_on.';
comment on column public.athlete_last_activity.last_meal_on is 'Latest meal_logs.logged_on.';
comment on column public.athlete_last_activity.last_measurement_on is
  'Latest body_measurements.measured_on.';
comment on column public.athlete_last_activity.last_checkin_at is
  'Latest weekly_checkins.updated_at (when he last wrote a check-in, not the week it is about). The app shows its local date.';

revoke all on table public.athlete_last_activity from anon, authenticated;
grant select on table public.athlete_last_activity to authenticated;
