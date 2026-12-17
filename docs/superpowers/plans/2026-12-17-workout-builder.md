# Step 6 — Workout builder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The trainer manages his exercise library, builds mesocycle programs (days, warm-up, exercises, versioned sets) and assigns/copies them to his athletes.

**Architecture:** Three SQL functions (security invoker, pgTAP-tested) do the multi-row writes; everything else is plain supabase-js table writes through TanStack Query, online only. Three feature folders (`library`, `builder`, `athletes`) behind `RequireTrainer` routes created up front, so parallel tasks never edit the same router lines.

**Tech Stack:** Postgres/pgTAP (Supabase CLI v3), React 19, React Router data mode, TanStack Query 5, Zod 4, React Hook Form (added in Task 0), shadcn/ui, i18next.

**Spec:** `docs/superpowers/specs/2026-12-17-workout-builder-design.md` (and `docs/schema-v1.md`, `CLAUDE.md`).

## Global Constraints

- Follow every rule in `CLAUDE.md` (scope, i18n, security, database conventions, "Done means").
- Every user-facing string in `src/locales/es/common.json` and `src/locales/en/common.json`, same keys; namespaces `library.*`, `builder.*`, `athletes.*` (Task 0 creates them).
- No new dependency beyond `react-hook-form` and `@hookform/resolvers` (added in Task 0).
- New SQL functions: `security invoker`, `set search_path = ''`, fully qualified names, `revoke execute … from public`, `grant execute … to authenticated`, never `anon`; refusals raise a stable code as the message.
- `src/lib/database.types.ts` is only ever regenerated with `npm run db:types`, never edited.
- Only Task 1 runs `db:reset`, `db:test` or `db:types` (one shared local stack).
- Trainer screens are online only: show the offline notice pattern of `src/features/invites/invite-athlete-page.tsx` when `useOnline()` is false.
- Mobile-first: one column, `h-11` touch targets, 16px inputs (`TextField` in `src/features/auth/form-fields.tsx`).
- Commits: English, conventional prefix, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Done: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test`, `npm run build` pass (and for Task 1: `npm run db:reset && npm run db:test`, types regenerated).

## Review Focus

1. A rep cell typed as "8-10", "8/10", "8/10 x lado" or "20" → parsed to the right min/max/per-side; "10/8" (min > max) → rejected with a message, not sent. (Task 3 test `parseReps`.)
2. "Only this week" on the last version week (W+1 has no version) restores the sets effective before the edit; when W+1 already has a version it is left untouched. (Task 1 tests.)
3. Deleting a day/exercise that already has athlete logs → the database refuses (FK `no action`); the UI shows `builder.errors.hasLogs`, not a generic error. (Task 3: map Postgres code `23503`.)
4. Archived exercises do not appear in the builder's exercise picker, but an archived exercise already in a plan still shows its name. (Task 2 `visibleExercises` test, Task 3 picker query `archived_at is null`.)
5. `next Monday` computed from a Sunday, a Monday and a mid-week day in the device's local time (never UTC). (Task 4 `nextMonday` test.)

---

### Task 0: Foundation (lead, on `feat/step-6-workout-builder`)

**Files:** `package.json`, `package-lock.json`, `src/components/ui/*` (shadcn add: input, label, textarea, select, dialog, card, badge, separator, alert-dialog, checkbox), `src/app/router.ts`, `src/app/routes/home.tsx`, stub pages `src/features/{library,builder,athletes}/*-page.tsx`, both `common.json`.

**Produces:** routes under `/trainer`: `exercises` → `ExercisesPage`, `exercises/categories` → `CategoriesPage` (`src/features/library/`), `programs` → `ProgramsPage`, `programs/:mesocycleId` → `ProgramPage` (`src/features/builder/`), `athletes` → `AthletesPage`, `athletes/:athleteId` → `AthletePage` (`src/features/athletes/`). Each stub exports its component by that name from `<kebab-name>.tsx` (e.g. `exercises-page.tsx`). Home links for the trainer to all four areas. `useOnline` moved to `src/lib/use-online.ts`.

- [ ] Install `react-hook-form @hookform/resolvers`, add the shadcn components, stubs, routes, home links, empty locale namespaces; move `useOnline`.
- [ ] Run the full app check list; commit `feat: scaffold the step 6 trainer routes and shared UI`.

### Task 1: Builder SQL functions (parallel, wave 1)

**Files:** Create `supabase/migrations/<ts>_create_builder_functions.sql` (with `npx supabase migration new create_builder_functions </dev/null`), `supabase/tests/database/08_builder_functions.test.sql`; regenerate `src/lib/database.types.ts`; update `CLAUDE.md` test list line and `docs/schema-v1.md` §7 note (one line each).

**Produces (exact signatures):**
- `public.copy_mesocycle(source_id uuid, target_athlete_id uuid, new_name text, new_starts_on date) returns uuid`
- `public.save_prescription(p_day_exercise_id uuid, p_week smallint, p_sets jsonb, p_only_this_week boolean) returns uuid` (the version id of week `p_week`)
- `public.activate_mesocycle(p_mesocycle_id uuid) returns void`
- Error codes: `not_found`, `invalid_request`.

Behaviour is in the spec ("Database"). Additional decisions:
- copy: `new_starts_on` must be null when `target_athlete_id` is null and a Monday otherwise (else `invalid_request`); `new_name` null → source name. Use `trainer_id = (select auth.uid())` for every new row; the source must be visible to the caller (`not_found` otherwise). Map old→new ids with temp tables or `insert … returning` loops; keep `position`, `kind`, `notes`, `set_number`, every set column.
- save_prescription: `p_week >= 1`; `p_sets` a non-empty JSON array (else `invalid_request`); the day exercise must be visible (`not_found`). Sets are deleted and re-inserted for the version. For only-this-week, compute the sets effective for `p_week + 1` **before** writing week `p_week`.
- activate: only athlete mesocycles with `starts_on`; the other active one of that athlete becomes `archived` first.

- [ ] Write `08_builder_functions.test.sql` using `tests.authenticate_as('t1')` etc. (see `04_training_plans.test.sql` for fixture style). Cases: template→A1 copy (row counts per table equal source, `copied_from_id`, status `draft`, `is_template` false, all ids new); A1 block→A1 next block; A1 block → template (`starts_on` null); T1 copying T2's template → `not_found`; T1 copying to B1 or X → RLS error; A1 calling copy → error; template copy with `new_starts_on` set → `invalid_request`; save new version W=3 (sets replaced, set_number from 1); save existing W replaces sets; only-this-week at W=2 with versions {1} → versions {1,2,3}, week 3 equals old week 1 sets; only-this-week where W+1 exists → W+1 unchanged; invalid set (min > max) → check violation and nothing written; activate swaps the active block; activate a template → `invalid_request`; meta tests still pass; `has_function_privilege('anon', …)` false for all three.
- [ ] `npm run db:reset && npm run db:test` → the new file fails (functions missing).
- [ ] Write the migration; `npm run db:reset && npm run db:test` → all pass.
- [ ] `npm run db:types`; app checks pass; commit `feat(db): add copy, prescription save and activation functions with tests`.

### Task 2: Exercise library UI (parallel, wave 1)

**Files:** `src/features/library/`: `library-api.ts` (queries/mutations), `exercise-search.ts` + `exercise-search.test.ts` (pure), `exercises-page.tsx`, `exercise-form.tsx`, `categories-page.tsx`; locale keys `library.*`.

**Produces:** `normalizeForSearch(s: string): string` (lowercase, strips accents: "Press Banca" ≈ "press banca", "Tracción" ≈ "traccion"); `visibleExercises(rows, { query, categoryId, showArchived })` returning the filtered list sorted by name with `localeCompare(…, 'es')`.

- [ ] Tests first for `normalizeForSearch` and `visibleExercises` (accents, archived hidden by default, category filter, sort order); run → fail; implement; run → pass.
- [ ] Exercises page: search box, category filter, list (name, category), add/edit in a dialog (name required, ≤ 200 chars; category select; technique notes; video URL validated with `z.url()` or empty), archive/unarchive (sets `archived_at`). Unique-name violation (Postgres `23505`) → `library.errors.duplicateName`.
- [ ] Categories page: list ordered by `position`, add, rename, move up/down (swap positions), archive.
- [ ] App checks pass; commit `feat: add the trainer's exercise library screens`.

### Task 3: Program builder UI (wave 2, after Task 1 is merged)

**Files:** `src/features/builder/`: `builder-api.ts`, `prescription.ts` + `prescription.test.ts` (pure), `programs-page.tsx`, `program-page.tsx`, `day-section.tsx`, `set-editor.tsx` (React Hook Form + Zod), `week-picker.tsx`; locale keys `builder.*`.

**Consumes:** Task 1 `save_prescription` via `supabase.rpc('save_prescription', …)`.

**Produces (pure, in `prescription.ts`):**
- `effectiveVersion<T extends { from_week: number }>(versions: T[], week: number): T | null` — largest `from_week ≤ week`.
- `parseReps(text: string): { min: number; max: number; perSide: boolean } | null` — accepts "5/8", "5-8", "20", "8/10 x lado", "8/10 por lado"; null for "10/8", "0", "", text.
- `formatReps(set): string` — "5–8", "20", "8–10 x lado" (es) via a `perSideLabel` argument.
- `formatEffort(set, t)` — "RIR 0–1", "Fallo", plus technique label.
- `currentProgramWeek(startsOn: string, today: Date): number` — `floor(days/7) + 1`, min 1, local dates.

- [ ] Tests first for all five (spec values above, plus Review Focus 1); fail; implement; pass.
- [ ] Programs page: his templates (and a "new program" form: name). Program page: rename, delete (with confirm), days list (add training day, add warm-up day — hidden once one exists, rename, up/down, delete with confirm), per day: exercises (picker of non-archived library exercises, up/down, notes, delete with confirm); week picker (templates start at 1, athlete blocks at `currentProgramWeek`); per day exercise the effective sets for that week and an editor (rows: reps text, per side, effort none/RIR/failure, RIR min/max, technique, notes; add/remove row; "only this week" checkbox) that calls `save_prescription`. A new day exercise gets a week-1 version with one default set (reps 8–12, RIR 1–2) in the same flow.
- [ ] Delete errors with code `23503` → `builder.errors.hasLogs`.
- [ ] App checks pass; commit `feat: add the program builder`.

### Task 4: Athletes, assign and copy UI (wave 2, after Task 1 is merged)

**Files:** `src/features/athletes/`: `athletes-api.ts`, `next-monday.ts` + `next-monday.test.ts`, `athletes-page.tsx`, `athlete-page.tsx`; locale keys `athletes.*`.

**Consumes:** Task 1 `copy_mesocycle`, `activate_mesocycle`; route `/trainer/programs/:mesocycleId` (Task 3) to open a block.

**Produces:** `nextMonday(today: Date): string` (ISO `YYYY-MM-DD`, local date; from a Monday returns the following Monday).

- [ ] Tests first for `nextMonday` (Sunday 2026-12-20 → 2026-12-21, Monday 2026-12-21 → 2026-12-28, Wednesday 2026-12-23 → 2026-12-28); fail; implement; pass.
- [ ] Athletes page: active links (`trainer_athletes` where `ended_at is null`, joined to `profiles.full_name`), including himself if self-linked. Athlete page: his mesocycles (name, status badge, starts_on); "assign template" dialog (template select, name, start date default `nextMonday`, must be a Monday) → `copy_mesocycle`, then navigate to the new block; per block: "copy to next block" (same dialog without template select), "save as template", "activate" (confirm), "open".
- [ ] Error codes → `athletes.errors.*`.
- [ ] App checks pass; commit `feat: add athlete plan assignment`.

### Task 5: Integration (lead)

- [ ] Merge the worktree branches into `feat/step-6-workout-builder`, resolve locale/merge conflicts, run every check including `db:reset`/`db:test`, a whole-branch review, then open the PR.
