# Step 11 — Trainer review of athlete logs and check-ins

Decided with Noé on 2026-12-17 and 2026-12-18. Shared rules:
`2026-12-18-wave2-shared-design.md`. Data model: `docs/schema-v1.md` (§5
trainer corrections, D6, D11, §11 step 11). One migration.

## Intent

The trainer stops opening each athlete's sheets. From his phone or laptop
he sees which athletes sent a new check-in, opens an athlete and reads his
training, daily metrics, meals, check-ins and measurements, fixes a wrong
number in place, and marks the check-in as reviewed. Trainer screens are
online only (CLAUDE.md).

## Goals

### 1. Athletes list (`/trainer/athletes`)
- Each athlete row adds:
  - a **"Check-in nuevo"** badge when one of his check-ins of the last 4
    weeks (`week_starts_on` is this week's Monday or one of the 3 before:
    `>= monday - 21` days) has no
    review by this trainer, or **"Check-in actualizado"** when one changed
    after this trainer's review (`weekly_checkins.updated_at >
    checkin_reviews.reviewed_at`); with a count when more than one. The
    4-week window keeps a new trainer from seeing the athlete's whole
    history as new;
  - **last activity**: the latest date among his sessions (`performed_on`),
    daily metrics (`recorded_on`), meal logs (`logged_on`), measurements
    (`measured_on`) and check-ins (the local date of `updated_at`, not the
    week it is about) — "hoy", "ayer", "hace 5 días".
- Order: himself first (as today), then athletes with a new or updated
  check-in, then by name.
- Fetched in a few queries for all his athletes (one per table, latest row
  per athlete), or one `security_invoker` view if that is simpler and
  tested. 40 athletes: either is fine.

### 2. Athlete page (`/trainer/athletes/:athleteId`)
The page keeps its current plan sections under a first tab, and gains tabs
(URL `?tab=`): **Planes** (today's content) · **Entreno** · **Diario** ·
**Comidas** · **Check-ins** · **Medidas**.

- **Entreno:** a week picker over his mesocycles (the block in effect per
  week, step 8's rule); per training day: status (done / incomplete /
  skipped / pending, D6), the session's date and notes, and per exercise the
  sets: target (from the effective prescription) vs reps × kg and the set
  note, with last week's numbers for comparison. **Corrections (§5):** tap
  reps, kg or the note to edit in place (update only; the trainer cannot add
  or remove sets; clearing a value to empty is allowed). Online: a failed
  save shows an error and restores the value.
  - Only weeks of mesocycles this trainer can read (his own blocks). After a
    trainer change, the previous trainer's blocks are not readable (their
    days and exercises are his library), so those weeks are not shown.
- **Diario:** a table by week (Mon–Sun rows) with weight, steps, sleep,
  stress, plus the week's averages and weight change (the
  `daily_metrics_weekly` view). Values editable in place (update only, §5).
  Arrows for other weeks; the last 8 weeks' averages as a compact list.
- **Comidas:** per day of the shown week, the meals of his active plan with
  a tick and the chosen option ("Opción 2"), ticks of an older plan listed
  under it (step 9's rule), and per day the eaten vs target totals (same
  functions as step 9). The day type is the automatic one (a session that
  date); the athlete's own switch stays on his phone, so a small note says
  the target assumes that. Read only (§5: no meal log writes).
- **Diario and Medidas corrections** are updates of existing rows only;
  clearing a value is allowed. Days without a row are read only.
- **Check-ins:** newest first; each opens to all answers with their labels,
  the texts and the message to the trainer. A **"Marcar como revisado"**
  button (and "Revisado el 12 dic" afterwards). If the athlete edited it
  after the review, it shows "Actualizado después de tu revisión" and the
  button again. Read only otherwise (§5).
- **Medidas:** table by date with every site, the change vs the previous
  measurement and the **body fat %** (the `body_fat_estimates` view). Values
  editable in place (update only, §5). Above it, the athlete's **sex and
  height** (`athlete_profiles`, insert or update by the trainer), needed for
  body fat, and the long- and short-term goals (same row; plain text).

### 3. Reviewed mark (the migration)
- New table **`checkin_reviews`**: `id`, `weekly_checkin_id`,
  `athlete_id`, `trainer_id`, unique `(weekly_checkin_id, trainer_id)` (one
  review per check-in **per trainer**: after a trainer change, the new
  trainer has his own marks and never hits the old trainer's row),
  `reviewed_at` (timestamptz, set by the server:
  default now(), and set to now() on update by the trigger or the RPC),
  `created_at`, `updated_at`.
  - Composite FK `(weekly_checkin_id, athlete_id)` → `weekly_checkins (id,
    athlete_id)` (add that unique constraint to `weekly_checkins`), on
    delete cascade (a deleted check-in takes its review). FK `trainer_id` →
    trainers on delete restrict (D-rules); `athlete_id` → profiles cascade.
  - RLS: the trainer selects, inserts and updates rows where `trainer_id =
    uid` and `athlete_id in (select private.trainer_athlete_ids())`; the
    athlete selects his own (not shown in the app yet). No deletes.
  - The check-in id is stable: from the base work on, an athlete's upsert
    never rewrites `weekly_checkins.id` (shared design, base item 5).
  - Marking goes through the RPC `mark_checkin_reviewed(p_weekly_checkin_id,
    p_seen_updated_at)` (security invoker, `set search_path = ''`, executable
    by `authenticated` only). The app passes the check-in's `updated_at` it
    displayed; the function raises `checkin_changed` when the row's
    `updated_at` differs (the athlete edited it while the trainer read it),
    so a mark never covers an unseen edit; the app then refetches and says
    so. Otherwise it upserts on `(weekly_checkin_id, trainer_id)`, and a
    trigger sets `reviewed_at := now()` on insert and update. The client
    clock is never trusted.
  - **Why a separate table:** the athlete may update his check-in row (its
    columns are all his), so a `reviewed_at` column there could be reset or
    forged by him, and the trainer has no update right on it (§5).
  - Comments on the table and columns; `updated_at` trigger; meta tests pass.
- **Release:** the migration is pushed to the hosted project before the PR
  merges (a merge deploys the app, which queries the new table). Claude
  runs the dry run and the push (Noé's standing permission, 2026-12-17).
- pgTAP (`12_checkin_reviews.test.sql`): T1 marks A1's check-in; can't mark
  B1's or X's; A1 can't insert or update a review; A1 reads his own; T2
  (after a trainer change) marks the same check-in in his own row; the
  composite FK rejects a review of A2's check-in under A1; marking twice
  keeps one row and moves `reviewed_at`; deleting the check-in removes the
  review; anon has nothing.
- `docs/schema-v1.md`: the table in §4, its RLS line in §5, the tests in §6,
  and the migration in §7.

## Non-goals

Replies or chat on check-ins. Progress charts and dashboards (out of MVP).
Editing meal ticks, sessions or check-ins (§5). An audit trail of
corrections (§8). Writing on behalf of the athlete (adding sets or days).

## Anti-goals

- Showing another trainer's athletes, or a former athlete's data (RLS
  already blocks it; the UI must not suggest otherwise).
- A correction that silently fails.
- A reviewed mark the athlete can set or clear.

## Testing

- Unit: the badge rule (none / new / updated), "last activity" from the
  per-table dates, relative day labels, the week table shaping.
- pgTAP as above; existing correction tests still pass.
- **Test data:** `seed.sql` has no log rows and existing pgTAP tests may
  rely on that, so it is not changed. A local-only script
  (`scripts/dev-review-data.sql`, synthetic numbers, run by hand after
  `db:reset`) inserts a few weeks of A1's sessions, set logs, daily metrics,
  meal logs, check-ins and measurements.
- Browser (dev server, local stack, seed users): T1 sees A1's new check-in
  badge, opens it, marks it reviewed, the badge goes; A1 edits the check-in,
  "actualizado" appears; T1 corrects a set's kg and a daily weight.

## Left to the builder

The tab component (shadcn Tabs is fine to add), query split, table layouts
on a phone (horizontal scroll is acceptable for the daily and measurement
tables), whether the list's data comes from queries or a view.
