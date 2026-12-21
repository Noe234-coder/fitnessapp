# Athlete meals and daily metrics (step 9) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The athlete's Comidas (`/meals?on=<date>`) and Diario (`/daily?on=<date>`) screens, offline-first, replacing the wave 2 placeholders.

**Architecture:** Cached athlete queries under `['athlete', userId, …]` (persisted, `offlineFirst`), pending outbox entries drawn on top with `applyOverlay`, writes as natural-key changes through the shared outbox (`standaloneChange`), and each feature's `CacheUpdates` (already registered in `providers.tsx`) writing sent rows into its cache. Every derived value is a pure function with a test; screens only compose them.

**Tech Stack:** React 19, TanStack Query, supabase-js, Dexie outbox (`src/lib/offline/`), i18next, Tailwind + shadcn/ui, Vitest (node env).

**Spec:** `docs/superpowers/specs/2026-12-18-athlete-daily-logging-design.md` (shared rules: `docs/superpowers/specs/2026-12-18-wave2-shared-design.md`).

## Global Constraints

- No migration, no new dependency. Don't touch `src/lib/offline/*`, `src/features/sync/*`, `providers.tsx`, `router.ts` unless unavoidable (and then minimally, reported).
- Every athlete query key starts `['athlete', userId, …]`.
- Writes: `meal_logs` upsert `{athlete_id, meal_id, logged_on}` + patch `{meal_option_id}`, delete by the same key; `daily_metrics` upsert `{athlete_id, recorded_on}` + only the changed field(s). Context `{kind:'meals', date}` / `{kind:'daily', date}`. Never `id`, never `updated_at`.
- A `daily_metrics` row whose fields are all null is kept (never deleted).
- kcal = 4P + 4C + 9F; macros only through `src/features/nutrition/macros.ts`, display through `nutrition/format.ts`.
- Dates: device-local `YYYY-MM-DD` (`localDateString`, `mondayOf`, `addDays`, `toLocalDate` from `training/weeks.ts`). Weeks start Monday.
- All UI strings through i18n, namespaces `meals.*` and `daily.*`, `es` and `en` with the same keys.
- Synthetic data only in tests and browser checks (`@fitnessapp.test`).

## Review Focus

1. A meal ticked on a day now shown as the other day type stays visible with its tick (test in Task 2: `shownMeals` keeps a ticked training-only meal on a rest day).
2. A tick whose option was deleted (`meal_option_id` null) or a stale option id not in the meal counts option 1 (test in Task 2: `eatenMacros`).
3. Weekly averages at exact halves round like Postgres `round(numeric)` (half away from zero), not banker's or float-noisy (test in Task 4: 80.125 → 80.13, stress 2.25 → 2.3).
4. A past date with only future `macro_targets` rows falls back to the plan totals, never to the future row (test in Task 2: `targetOn`).
5. Sleep typed as "7", "7:05", "7h30", "24:00" and "7:60" (refused) (test in Task 4: `parseSleepInput`).

---

### Task 1: Meals data layer (queries, writes, cache updates)

**Files:**
- Create: `src/features/meals/meals-api.ts`, `src/features/meals/meal-writes.ts`, `src/features/meals/meal-writes.test.ts`, `src/features/meals/meal-logs-cache.ts`, `src/features/meals/meal-logs-cache.test.ts`
- Modify: `src/features/meals/meals-cache-updates.ts` (replace placeholder), `src/features/training/training-api.ts` (export `readAll` only)

**Interfaces:**
- Produces:
  - `mealKeys = { plans(userId), swaps(userId), targets(userId), logsAll(userId), logsOn(userId, date) }` → `['athlete', userId, 'meal-plans' | 'swaps' | 'macro-targets' | 'meal-logs', …]`.
  - Types `AthleteMealPlan` (id, trainer_id, name, status, guidelines, meals sorted → options sorted → items sorted with `food {id,name,protein_g,carbs_g,fat_g,unit_name,unit_grams}`), `AthleteMeal`, `AthleteOption`, `AthleteItem`, `AthleteSwap` (id, trainer_id, from_food_id, factor, factor_max, nutrient_group, note, to_food {name, unit_name, unit_grams}), `TargetRow` (effective_on, day_type, protein_g, carbs_g, fat_g), `MealLogRow` (athlete_id, meal_id, logged_on, meal_option_id), `MealLogsData = { since: string | null; rows: MealLogRow[] }`.
  - `mealPlansQuery(userId)`, `swapsQuery(userId)`, `targetsQuery(userId)`, `mealLogsQuery(userId)` (last 90 days: `since = addDays(today, -90)`), `mealLogsOnQuery(userId, date)` (one date, `since: null`).
  - `tickChange({userId, mealId, date, optionId}): OutboxChange` (upsert), `untickChange({userId, mealId, date}): OutboxChange` (delete).
  - `overlayMealLogs(rows, entries): MealLogRow[]`; `applySentMealLog(data, entry, row): MealLogsData`.
  - `mealsCacheUpdates: CacheUpdates` (tables `['meal_logs']`).

- [ ] **Step 1: Failing tests** — `meal-writes.test.ts`: tick → `{table:'meal_logs', op:'upsert', key:{athlete_id:'u1', meal_id:'m1', logged_on:'2026-12-12'}, patch:{meal_option_id:'o1'}, group:'meal_logs:u1|m1|2026-12-12', context:{kind:'meals', date:'2026-12-12'}}`; untick → same key, `op:'delete'`, `patch:{}`; `upsertPayload` of a stored tick has no `id`. `meal-logs-cache.test.ts`: overlay adds a pending tick, removes an untick, ignores other tables; `applySentMealLog` adds/replaces the returned row picked to the four columns and removes on delete.
- [ ] **Step 2: Run** `npx vitest run src/features/meals` → FAIL (modules missing).
- [ ] **Step 3: Implement** the files above. `meals-api.ts` reuses the step 7 embed names (`meals!meals_meal_plan_id_athlete_id_trainer_id_fkey`, …, `food:foods!meal_option_items_food_id_trainer_id_fkey`, `to_food:foods!food_swaps_to_food_id_trainer_id_fkey`), filters `athlete_id = userId`, plans `status <> 'draft'`, swaps `archived_at is null`, sorts with `sortByDisplayOrder`, pages with the exported `readAll`. Cache updates: `onSent` cancels and `setQueriesData` on prefix `mealKeys.logsAll(userId)`; `onFlushed` invalidates `['athlete', *, 'meal-logs']`.
- [ ] **Step 4: Run** `npx vitest run src/features/meals` → PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat(meals): athlete meal queries, tick writes and cache updates`.

### Task 2: Meals day logic (day type, shown meals, totals, swaps)

**Files:**
- Create: `src/features/meals/day-type.ts` (+ test), `src/features/meals/meal-day.ts` (+ test), `src/features/meals/swap-amount.ts` (+ test)

**Interfaces:**
- Produces:
  - `type DayType = 'training' | 'rest'`; `autoDayType(sessions: readonly {performed_on: string}[], date): DayType`; `type OverrideStorage = Pick<Storage,'getItem'|'setItem'|'removeItem'>`; `overrideKey(userId)` = `fitnessapp.mealDayType.<userId>`; `readOverride(storage, userId, date): DayType | null`; `writeOverride(storage, userId, date, value: DayType | null, today): void` (drops entries older than `today − 60` days; `null` removes); `effectiveDayType(auto, override)`.
  - `shownMeals(plan, dayType, ticks: readonly MealLogRow[]): AthleteMeal[]` (position order; `day_type` all/match or ticked on that date); `otherPlanTicks(plans, activePlanId, ticks): {meal, option, plan}[]`; `optionEaten(meal, optionId): AthleteOption | null` (the chosen option if it is one of the meal's, else option 1); `eatenMacros(entries: {meal, optionId}[]): Macros`; `targetOn(rows, dayType, date): TargetRow | null` (latest `effective_on ≤ date`, else null — never a future row); `dayTarget(rows, plan, dayType, date): {macros, source: 'target'|'plan', effectiveOn}`.
  - `swapAmount(grams, swap): {gramsMin, gramsMax: number|null, unitsMin, unitsMax: number|null}` (units null without `to_food.unit_grams`; max null when `factor_max` null or equal).

- [ ] **Step 1: Failing tests** with these values: `autoDayType` training when a session's `performed_on` equals the date; override flips and an entry dated 61 days before today is dropped on write, 60 kept; `shownMeals` on rest hides a 'training' meal unless ticked that date, keeps 'all'; `otherPlanTicks` lists only ticks whose meal is not in the active plan; `eatenMacros` with `optionId` null or foreign uses option 1; `targetOn` with rows 2026-12-01 and 2026-12-20 on 2026-12-10 → the 12-01 row, on 2026-11-30 → null; `dayTarget` without a row → plan totals (`dayTotals(meals)[dayType]`); `swapAmount(200, {factor:2, factor_max:2.25, to_food unit_grams 63})` → `{gramsMin:400, gramsMax:450, unitsMin≈6.349, unitsMax≈7.143}`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(meals): day type, meals shown, eaten vs target and swap amounts`.

### Task 3: Meals screen

**Files:**
- Create: `src/features/meals/use-meals.ts`, `src/features/meals/meal-card.tsx`, `src/features/meals/swaps-dialog.tsx`, `src/features/meals/day-totals-card.tsx`, `src/features/meals/date-param.ts` (+ test)
- Modify: `src/features/meals/meals-page.tsx` (replace placeholder), `src/locales/{es,en}/common.json` (`meals.*`)

**Interfaces:**
- Consumes: Tasks 1–2; `usePlan`, `useBlockLogs`, `useUserId` (training); `useOutboxEntries`, `outbox` (sync); `queryView`.
- Produces: `parseDateParam(raw: string | null): string | null` (a real `YYYY-MM-DD`, else null) — used by Task 5 too.

- [ ] **Step 1: Failing test** `date-param.test.ts`: `'2026-12-12'` → itself; `'2026-02-30'`, `'x'`, null → null.
- [ ] **Step 2:** implement `parseDateParam`; run → PASS.
- [ ] **Step 3: Screen.** Header with ‹ date › (today link when not today), "Entreno / Descanso" two-button switch (`aria-pressed`), totals card (eaten / target, difference with `DiffLine`, source "objetivo desde {date}" or "según el plan"), meals list (card: name, notes, check button 44 px; options collapsed except the chosen or option 1, each with label, notes, items "{{amount}} g / ml" or unit form, `MacroLine`; tapping an item opens the swaps dialog), "Otras comidas registradas" section (meal, option, macros, untick only), "Pautas" button opening a dialog with `guidelines` (pre-wrap), empty states (no active plan, plan with no meals, offline with nothing cached via `NoConnectionScreen`). Future dates: no tick buttons, no option choice. Writes: `void outbox.enqueue(tickChange(...))`.
- [ ] **Step 4:** `npm run typecheck && npm run lint && npm run test`.
- [ ] **Step 5: Commit** `feat(meals): the athlete's meals screen`.

### Task 4: Daily metrics data and pure logic

**Files:**
- Create: `src/features/daily/daily-api.ts`, `src/features/daily/daily-writes.ts` (+ test), `src/features/daily/daily-input.ts` (+ test), `src/features/daily/weekly-summary.ts` (+ test), `src/features/daily/daily-cache.ts` (+ test)
- Modify: `src/features/daily/daily-cache-updates.ts` (replace placeholder)

**Interfaces:**
- Produces:
  - `dailyKeys.metrics(userId)` → `['athlete', userId, 'daily-metrics']`; `DailyRow = {athlete_id, recorded_on, fasted_weight_kg, steps, sleep_minutes, stress}` (numbers or null); `dailyMetricsQuery(userId)` (all rows, paged).
  - `type DailyFields = Partial<Pick<DailyRow,'fasted_weight_kg'|'steps'|'sleep_minutes'|'stress'>>`; `metricsChange({userId, date, fields}): OutboxChange` (upsert only, key `{athlete_id, recorded_on}`, patch = fields).
  - `parseWeightKg` (>0, ≤ 999.99, ≤ 2 decimals, comma ok), `parseSteps` (whole, 0–9 999 999), `parseSleepInput` (`H`, `H:MM`, `HhMM`, `Hh`; minutes 0–59; total ≤ 1440) → `ParseResult<number>`; `formatSleep(minutes)` → "7:05".
  - `weeklySummary(rows, monday): {avgWeightKg, avgSteps, avgSleepMinutes, avgStress, weightDays, weightChangeKg}` — `daily_metrics_weekly` math: averages over non-null values of the week, rounded half away from zero (2 / 0 / 0 / 1 decimals) in integer arithmetic; change = this week's rounded avg − the rounded avg of the latest earlier week with a weight, null when either is missing.
  - `overlayDaily(rows, entries)`, `applySentDaily(rows, entry, row)`; `dailyCacheUpdates`.
- [ ] **Step 1: Failing tests:** writes (key, patch only the field, context daily, no id); inputs ("80,5" → 80.5, "80.555" invalid, "0" invalid, "" → null; "7:30" → 450, "7" → 420, "7h30" → 450, "24:00" → 1440, "24:01" invalid, "7:60" invalid); summary pinned example: week 2026-12-07 weights 80.10, 80.15 (avg 80.125 → 80.13), steps 1000, 2001 (1500.5 → 1501), sleep 420, 421 (420.5 → 421), stress 2, 3, 2, 2 (2.25 → 2.3), a row with all nulls not counted, `weightDays` 2; previous week with weights none, two weeks before avg 81.00 → change −0.87; the same numbers checked against the view on the local DB during the browser phase.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(daily): daily metrics queries, writes, input parsing and weekly summary`.

### Task 5: Diario screen

**Files:**
- Create: `src/features/daily/day-card.tsx`, `src/features/daily/stress-picker.tsx`, `src/features/daily/week-list.tsx`, `src/features/daily/use-daily.ts`
- Modify: `src/features/daily/daily-page.tsx`, `src/locales/{es,en}/common.json` (`daily.*`)

- [ ] **Step 1: Screen.** `?on=` date (today default, future dates clamped to read-only); card with `DebouncedField` (training's) for weight, steps, sleep, and the 11-button stress picker (tap the selected value again → null); each commit enqueues `metricsChange` with that field only; week header ‹ week of {date} ›; seven rows (Mon–Sun, values or "—"), tapping one sets `?on=`; summary card (averages, days with weight, change signed).
- [ ] **Step 2:** typecheck, lint, test. **Step 3: Commit** `feat(daily): the athlete's daily metrics screen`.

### Task 6: pgTAP, docs, full checks, browser check

**Files:**
- Create: `supabase/tests/database/12_meal_log_upsert.test.sql`
- Modify: `CLAUDE.md` (project structure: meals, daily), `docs/schema-v1.md` §11 (one line, step 9)

- [ ] **Step 1:** pgTAP: as A1 (with a fixture plan inserted as postgres), upsert a `meal_logs` row on `(athlete_id, meal_id, logged_on)` without an id twice (second changes `meal_option_id`) → one row with the new option; delete by natural key → no row. Run under the DB lock: `npm run db:reset && npm run db:test`, `npm run db:types` → no diff.
- [ ] **Step 2:** `npm run format:check && npm run lint && npm run typecheck && npm run test && npm run build`.
- [ ] **Step 3:** Browser check (one `flock` invocation): reset, synthetic plan/targets/session for A1, preview on 4181, headless Chromium script: tick/untick offline → reload → online → rows land once; daily typed offline in two fields → one row; day-type switch; older-plan ticks; swaps amounts; 360 px layout; reset again.
- [ ] **Step 4:** Commit docs and test; push `feat/step-9-meals-daily`.
