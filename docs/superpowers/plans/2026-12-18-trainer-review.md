# Step 11 — Trainer review Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The trainer sees which athletes sent a new or updated check-in,
reads each athlete's training, daily metrics, meals, check-ins and
measurements in tabs, corrects numbers in place and marks check-ins as
reviewed.

**Architecture:** One migration adds `checkin_reviews` (server-set
`reviewed_at` by trigger) and a `security_invoker` view
`athlete_last_activity`. The app gets a `src/features/review/` folder: pure
shaping functions with tests, one online-only API module (TanStack Query
keys under `['review', trainerId, …]`, never `['athlete', …]`), and one
component per tab. The athletes list and the athlete page are extended.

**Tech Stack:** Postgres/pgTAP (Supabase CLI v3), React 19, React Router
data mode, TanStack Query, i18next, Tailwind + shadcn (Tabs from the
installed `radix-ui` package), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-18-trainer-review-design.md`
(shared rules: `2026-12-18-wave2-shared-design.md`).

## Global Constraints

- Trainer screens are online only: no outbox, no persisted keys.
- Corrections are updates of existing rows only (`set_logs`,
  `daily_metrics`, `body_measurements`); clearing to null allowed; a
  failed save shows an error and restores the value.
- The client never sends `reviewed_at`; the server sets it on insert and on
  update.
- Only his own blocks (`mesocycles.trainer_id = trainer`) and his own meal
  plans and targets are read.
- All strings in i18n namespace `review`, es + en.
- No new npm dependency. Every DB command under
  `flock /tmp/claude-1000/fitnessapp-db.lock`.

## Review Focus

- Marking a check-in that the athlete edits later → `updated_at >
  reviewed_at` → "updated" (badge test in Task 2, pgTAP in Task 1).
- Clearing a corrected field (empty text) → sends null, not a parse error
  (parse tests in Task 2).
- A week with no block of his (trainer change, before first block) → the
  Entreno tab says so instead of showing another trainer's plan (Task 4).
- A meal log of another trainer's plan (meal not readable) → listed as an
  older-plan tick without a name, still counted with zero macros (Task 2
  `mealsDay` test).
- Self-linked trainer → still first in the list even with no check-in
  (Task 2 ordering test).

---

### Task 1: Migration `checkin_reviews` + view `athlete_last_activity`, pgTAP, types, schema doc

**Files:**
- Create: `supabase/migrations/<ts>_checkin_reviews.sql`,
  `supabase/tests/database/14_checkin_reviews.test.sql`
- Modify: `src/lib/database.types.ts` (generated), `docs/schema-v1.md`
  (§1 count, §4, §5, §6, §7)

Decisions:
- `weekly_checkins` gets `unique (id, athlete_id)`.
- `checkin_reviews (id, weekly_checkin_id, athlete_id, trainer_id,
  reviewed_at default now(), created_at, updated_at)`, unique
  `(weekly_checkin_id, trainer_id)`, FK `(weekly_checkin_id, athlete_id)` →
  `weekly_checkins (id, athlete_id)` on delete cascade, `trainer_id` →
  trainers restrict, `athlete_id` → profiles cascade; indexes on the FKs.
- Trigger `private.set_reviewed_at()` before insert or update:
  `new.reviewed_at := now()`. Ownership columns immutable on update
  (reuse `private.reject_log_ownership_change()` with a WHEN clause).
- RLS: trainer select/insert/update where `trainer_id = uid and athlete_id
  in trainer_athlete_ids()`; athlete select own. Grants: select, insert,
  update to authenticated; nothing to anon.
- View `athlete_last_activity` (security_invoker): per athlete
  `last_session_on`, `last_daily_on`, `last_meal_on`,
  `last_measurement_on`, `last_checkin_at` (max updated_at).

- [ ] Write the pgTAP test: T1 marks A1's check-in (upsert on
  `(weekly_checkin_id, trainer_id)`); marking twice keeps one row and moves
  `reviewed_at` (old value forced with the trigger disabled, as postgres);
  client-sent `reviewed_at` ignored; T1 can't mark B1's or X's; A1 can't
  insert or update; A1 reads his own; T1 can't delete; composite FK
  rejects A2's check-in under A1; after a trainer change T2 marks the same
  check-in in his own row; deleting the check-in removes the reviews; anon
  has nothing; the view returns T1's athletes only, with the right dates.
- [ ] Run `db:reset && db:test` under the lock → fails (no table).
- [ ] Write the migration; reset + test + `db:types` under the lock → pass.
- [ ] Update `docs/schema-v1.md`; commit.

### Task 2: Pure review logic (TDD)

**Files (each with a `.test.ts`):** `src/features/review/`
- `checkin-status.ts`: `reviewState(checkin: {updated_at}, review:
  {reviewed_at} | null): 'new' | 'reviewed' | 'updated'`;
  `checkinBadges(checkins, reviews, todayMonday): {newCount, updatedCount}`
  (window: `week_starts_on >= addDays(todayMonday, -28)`).
- `last-activity.ts`: `lastActivityOn(row): string | null` (latest of the
  four dates and the local date of `last_checkin_at`);
  `relativeDays(date, today): number`.
- `athlete-order.ts`: `orderForReview(athletes, pending: Set<string>)` →
  self, then pending, then the existing name order (stable).
- `week-rows.ts`: `weekDates(monday): string[]` (7);
  `dailyWeekRows(monday, rows)` → 7 rows with the row or null.
- `inputs.ts`: `parseSteps`, `parseSleep` ("7:30", "7h30", "450" minutes →
  450; 0–1440), `parseStress` (0–10), `parseBodyWeight` (>0, 2 dec),
  `parseCentimetres` (>0, 1 dec), `formatSleep(minutes)` → "7:30". Empty →
  null for all.
- `measurement-changes.ts`: `withChanges(rows desc)` → each row with the
  per-site difference vs the previous (older) measurement that has the
  site.
- `meals-day.ts`: `mealsDay({plans, activePlanId, logs, date, isTraining,
  targets})` → `{ meals: [{meal, log}], olderTicks: [{meal|null, option|null,
  log}], eaten: Macros, target: Macros | null, targetSource: 'saved' |
  'plan' }`; eaten = chosen option (or option 1) macros via
  `optionMacros`; target = `targetOn(rows, date, dayType)` (latest
  `effective_on ≤ date`, no future fallback) else the plan's `dayTotals`.
- `training-week.ts`: `reviewDay(day, week, logs, timing)` → status,
  session, per exercise rows `{setNumber, prescribed, logged, last}` using
  `effectiveVersion`, `dayStatus`, `isLoggedSet`, `lastWeekLog`.

- [ ] For each file: failing test → implementation → passing → commit.

### Task 3: Review API + athletes list badges and last activity

**Files:** Create `src/features/review/review-api.ts`; modify
`src/features/athletes/athletes-page.tsx`, locales.

- `reviewKeys` under `['review', trainerId, …]`.
- `fetchListSummary(trainerId, athleteIds, todayMonday)` → check-ins of
  the window, his reviews of them, `athlete_last_activity` rows.
- List row: name, badges ("Check-in nuevo", "Check-in actualizado", with
  "· n" when > 1), "Actividad: hoy / ayer / hace n días"; ordering from
  `orderForReview`.
- [ ] Implement, typecheck, lint, commit.

### Task 4: Athlete page tabs (Planes, Entreno, Diario, Comidas, Check-ins, Medidas)

**Files:** `npx shadcn@latest add tabs` (no new package: `radix-ui`
present); modify `src/features/athletes/athlete-page.tsx`; create
`src/features/review/{review-tabs,correction-field,week-nav,training-tab,
daily-tab,meals-tab,checkins-tab,measurements-tab}.tsx`.

- `?tab=` holds the tab (`plans` default); `?on=` the week Monday.
- `CorrectionField`: shows the value; commits on blur/Enter when parsed
  and changed; on error shows `review.saveError` and restores.
- Check-ins: mark reviewed → upsert, refresh list summary and reviews.
- Medidas: profile editor (sex, height, goals) → upsert
  `athlete_profiles` on `athlete_id`; body fat from `body_fat_estimates`.
- [ ] Implement, typecheck/lint/test/build, commit.

### Task 5: Dev data, docs, browser check

**Files:** Create `scripts/dev-review-data.sql`; modify `CLAUDE.md`.
- Synthetic data for A1 (block by T1 with sessions/sets in recent weeks,
  daily metrics, meal plan + logs, two check-ins, measurements).
- [ ] Browser script (outside the repo, headless chromium): list badge →
  open → mark reviewed → badge gone → A1 edits → "actualizado" → correct a
  set kg and a daily weight → body fat after sex/height → 390 px layout.
- [ ] All checks; push branch.
