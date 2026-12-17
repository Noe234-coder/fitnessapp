# Step 6 — Workout builder: design

Approved by Noé on 2026-12-17 ("Step 6: workout builder", the three-part split,
library in the app now). Data model: `docs/schema-v1.md` (D4, D5, D6, D7, §11).

## Intent

The trainer builds mesocycle programs in the app instead of his sheets:
named training days plus one warm-up day, an ordered exercise list per day,
and sets that change week to week. He keeps templates and copies them to
athletes, and an athlete's block to his next one. The athlete screens (step 8)
read what this step writes.

## Goals

1. **Exercise library** — list, search, add, edit and archive his exercises
   (name, movement category, technique notes, video link); manage his movement
   categories (add, rename, reorder, archive).
2. **Program builder** — create/rename/delete a mesocycle; add, rename,
   reorder and delete training days and the one warm-up day; add exercises
   from the library to a day, reorder them, coach notes; edit the sets of a
   day exercise for a chosen program week, with "only this week".
3. **Assign and copy** — a list of his active athletes; per athlete, his
   mesocycles; "assign template" (copy to the athlete, `starts_on` defaulting
   to next Monday), "copy to next block", "save as template", "activate".

## Non-goals

Exercise import from his sheets (step 5); athlete screens (step 8); offline
for trainer screens (CLAUDE.md: trainer screens may assume online); drag and
drop; volume analytics; exercise videos upload (a URL only).

## Anti-goals

- An edit that silently changes weeks already trained (D5: past weeks keep
  their targets).
- A copy that leaks rows across trainers or athletes, or mixes template and
  athlete rows (the composite FKs must keep rejecting it).
- Half-written state: a prescription version without its sets, two active
  mesocycles, a copy missing children. Multi-row writes are one transaction.

## Approaches (for the multi-row writes)

1. **Client-side sequences of table writes** — no new SQL, but not atomic:
   a failed request leaves a version without sets or a half copy.
2. **SQL functions called with `rpc()` (security invoker)** — atomic, tested
   with pgTAP, RLS still applies because they run as the caller.
3. **Edge Functions** — atomic, but service-role access is not needed and
   would bypass RLS. Rejected.

**Picked: 2** for the copy, the prescription save and activation. Single-row
edits (names, positions, notes, library rows) stay plain table writes.

## Database (one new migration, `…_create_builder_functions.sql`)

All `language plpgsql`, `security invoker`, `set search_path = ''`, fully
qualified names, `grant execute … to authenticated` only. They raise a stable
code as the message on refusal (like `accept_invitation()`).

- **`public.copy_mesocycle(source_id uuid, target_athlete_id uuid, new_name text, new_starts_on date) returns uuid`**
  Deep-copies mesocycle → training_days → day_exercises →
  exercise_prescriptions → prescribed_sets with new ids, the caller's
  `trainer_id`, `athlete_id = target_athlete_id` (null = template), status
  `draft`, `copied_from_id = source_id`, `starts_on = new_starts_on` (must be
  null for a template). Covers template → athlete, athlete → his next block,
  anything → template. Every prescription version is copied as is (builder's
  call, see below). Codes: `not_found` (source not visible to the caller),
  `invalid_request`.
- **`public.save_prescription(day_exercise_id uuid, week smallint, sets jsonb, only_this_week boolean) returns uuid`**
  Writes the sets of version `week` of a day exercise: creates the version if
  missing, replaces its sets otherwise. With `only_this_week`, and when
  `week + 1` has no version, first creates version `week + 1` with the sets
  that were effective for `week + 1` before the change (D5, §11). `sets` is
  an array of `{ target_reps_min, target_reps_max, is_per_side, target_effort,
  target_rir_min, target_rir_max, technique, notes }`; `set_number` is the
  array position. The table checks still validate every set.
- **`public.activate_mesocycle(mesocycle_id uuid) returns void`**
  Archives the athlete's current active mesocycle (if any) and activates
  this one, in one transaction. Requires an athlete mesocycle with
  `starts_on`. Code: `not_found`, `invalid_request`.

Tests: `supabase/tests/database/08_builder_functions.test.sql` — copy of each
kind (row counts per table, lineage, new ids, status draft), T1 can't copy
T2's template or copy to B1/X, an athlete can't call any of them usefully,
save_prescription (new version, replace, only-this-week restore, existing
W+1 untouched, invalid set rejected), activate (swaps active, rejects a
template).

## App

- `src/features/library/` — exercises and categories: `library-api.ts`
  (queries/mutations), `exercises-page.tsx` (`/trainer/exercises`),
  `exercise-form.tsx`, `categories-page.tsx` (`/trainer/exercises/categories`),
  pure helpers with tests (search/sort normalisation).
- `src/features/builder/` — `/trainer/programs` (templates list + create),
  `/trainer/programs/:mesocycleId` (days, exercises, sets),
  `prescription.ts` (pure: effective version for week W; parse/format "5/8",
  "8/10 x lado", "1 A 0", "F + P" like the sheet; tests), the set editor form
  with React Hook Form + Zod.
- `src/features/athletes/` — `/trainer/athletes` (active athletes),
  `/trainer/athletes/:athleteId` (his mesocycles, assign/copy/activate),
  `next-monday.ts` with tests.
- Home: trainer links to Programs, Exercises, Athletes, Invite athlete.
- Shared UI: shadcn components added in the foundation commit (input, label,
  textarea, select, dialog, card, badge, separator, alert-dialog).
- All strings in `es` and `en`, under `library.*`, `builder.*`, `athletes.*`.
- TanStack Query, online only, no persistence (step 12).

## Builder's calls (Claude's, for Noé to check)

- Copy keeps every prescription version as is; the trainer edits the copy.
- The week picker in the builder: templates start at week 1; an athlete
  mesocycle with `starts_on` opens on its current program week.
- Reordering uses up/down buttons (no drag and drop dependency).
- Deleting a training day or day exercise that has logs fails at the
  database (`on delete no action`); the UI shows a clear error, not a retry.
- React Hook Form and `@hookform/resolvers` are added (CLAUDE.md: "added with
  the first large form (step 6)").

## Left to the builder

Visual layout within the existing mobile-first shell; exact copy text; error
messages per code.
