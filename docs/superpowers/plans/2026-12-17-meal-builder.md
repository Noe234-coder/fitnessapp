# Step 7 — Meal builder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The trainer keeps his food library and swap table in the app, and builds each athlete's meal plan (meals, options, items) with every macro computed from his foods, plus a dated history of daily targets.

**Architecture:** One migration drops the typed meal targets, adds `food_swaps.factor_max`, and adds three security-invoker SQL functions for the multi-row writes (`copy_meal_plan`, `activate_meal_plan`, `duplicate_meal_option`), tested with pgTAP. Everything else is plain supabase-js table writes through TanStack Query, online only, in one feature folder `src/features/nutrition/`. Macro arithmetic is pure and unit-tested; the screens compute from items × foods, never from typed numbers.

**Tech Stack:** Postgres/pgTAP (Supabase CLI v3), React 19, React Router data mode, TanStack Query 5, Zod 4, React Hook Form, shadcn/ui, i18next.

**Spec:** `docs/superpowers/specs/2026-12-17-meal-builder-design.md` (and `docs/schema-v1.md` D8–D10, §4, `CLAUDE.md`).

## Global Constraints

- Every rule in `CLAUDE.md` (scope, i18n, security, database conventions, "Done means").
- The local Supabase stack is shared with another agent: every `db:*` command runs under `flock /tmp/claude-1000/fitnessapp-db.lock`.
- New SQL functions: `language plpgsql`, `security invoker`, `set search_path = ''`, fully qualified names, `revoke all … from public, anon`, `grant execute … to authenticated`; refusals raise `not_found` / `invalid_request` as the message.
- `src/lib/database.types.ts` only ever regenerated (`npm run db:types`), never edited.
- Strings in `src/locales/es/common.json` and `src/locales/en/common.json`, same keys, namespace `nutrition.*` (plus `home.foods`). Numbers through `Intl.NumberFormat(i18n.language)` (decimal comma in `es`); inputs accept "12,5" and "12.5".
- kcal = 4·P + 4·C + 9·F, never stored. Totals and differences from unrounded grams; rounding only for display (1 decimal for grams, 0 for kcal).
- Option 1 of a meal = lowest `position`, ties by `created_at`, then `id`. The display order of options uses the same order.
- Trainer screens are online only (`TrainerPage` shows the offline notice).
- Mobile-first: one column, `h-11` touch targets, `TextField` inputs.
- No new npm dependency.
- Commits: English, conventional prefix, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A unit item ("Huevo L" × 2, `unit_grams` 60) counts 120 g in the option's macros, and an option with an archived food still shows that food's name and macros. (Task 2 `itemGrams` test; Task 4 tree read without an `archived_at` filter.)
2. Duplicating an option when every option of the meal has the default position 0 puts the copy right after the source, not at the end, and option 1 stays option 1. (Task 1 pgTAP: renumbering with ties.)
3. "Save as daily target" twice on the same date leaves one training row and one rest row with the second values. (Task 1 pgTAP upsert; Task 4 `onConflict: 'athlete_id,effective_on,day_type'`.)
4. Adding a swap pair that exists archived restores that row with the new factor/range instead of failing on the unique key; adding a pair that exists active shows "already exists". (Task 3 `saveSwap` behaviour and `nutritionErrorKey` 23505 test.)
5. A factor range typed reversed ("1,3" then "1,2") is refused in the form before it reaches the check constraint; "1,2" and "1,2" is shown as "×1,2". (Task 2 `parseSwapForm` and `formatFactor` tests.)

---

### Task 1: Migration, pgTAP and types

**Files:**
- Create: `supabase/migrations/<ts>_meal_builder.sql` (`npx supabase migration new meal_builder </dev/null`), `supabase/tests/database/10_meal_builder.test.sql`
- Modify: `supabase/tests/database/05_nutrition_plans.test.sql`, `06_athlete_logs.test.sql`, `07_views.test.sql` (drop the target columns from every `meals` insert/update; remove the three `meals_target_*_check` tests; plan count 86 → 83), `src/lib/database.types.ts` (regenerated), `docs/schema-v1.md` (D9, D10, `meals` and `food_swaps` entries, §7 one line), `CLAUDE.md` (test list: `10_meal_builder`)

**Interfaces — Produces:**
- `meals` without `target_protein_g`, `target_carbs_g`, `target_fat_g`.
- `food_swaps.factor_max numeric(6,3)` null or ≥ `factor`, check `food_swaps_factor_range_check`.
- `public.copy_meal_plan(p_source_id uuid, p_target_athlete_id uuid, p_new_name text) returns uuid` — source must have `trainer_id = auth.uid()` and be visible, else `not_found`; null source or target → `invalid_request`; `p_new_name` null → source name; new plan: status `draft`, same `trainer_id`, `guidelines`, `copied_from_id = source`; meals, options, items copied with every column and position (archived foods included). RLS refuses a target who is not his active athlete (42501).
- `public.activate_meal_plan(p_meal_plan_id uuid) returns void` — locks the plan (`for update`), `not_found` unless his; no-op if active; archives the athlete's other active plan **from the same trainer**, then activates (draft or archived).
- `public.duplicate_meal_option(p_meal_option_id uuid) returns uuid` — locks the option's meal row; `not_found` unless his; inserts a copy (label, notes, items) and renumbers the meal's options 0..n in display order (position, created_at, id) with the copy right after the source.

- [ ] **Step 1: Write `10_meal_builder.test.sql`** (fixtures as postgres with fixed ids `…000000000a<kind><n>`; t1 foods incl. one unit food and one archived food; t2 food; A1 plan of T1 (active) with 2 meals, meal 1 with 2 options at position 0, items incl. a unit item and the archived food; A1 draft plan; B1 plan of T2). Assertions:
  - `hasnt_column('public','meals','target_protein_g')` (and carbs, fat); `has_column('public','food_swaps','factor_max')`.
  - swap check: `factor 1.2, factor_max 1.3` lives; `factor_max = factor` lives; `factor 1.3, factor_max 1.2` throws `23514` `food_swaps_factor_range_check`.
  - function meta: exist with return types; plpgsql and not security definer; `search_path=""`; commented; anon cannot execute; authenticated can; not PUBLIC.
  - copy A1 plan → A2 (`'Volumen A2'`): plan row `(t1, a2, 'Volumen A2', 'draft', guidelines, copied_from_id = source)`; `bag_eq` of content (meal name/position/day_type/notes, option position/label/notes, item food_id/position/amount/amount_unit) source vs copy; every copied row `(t1, a2)`; no shared ids; source unchanged; copy to A1 with null name keeps the name.
  - refusals: T2's plan → `not_found`; to B1 or X → `42501` on `meal_plans`; null source / null target → `invalid_request`; no plan left behind (count of `copied_from_id is not null` = 2).
  - duplicate option 1 of meal 1 (both options at position 0): returns a new id; positions in display order are `{source 0, copy 1, other 2}`; copy's items equal the source's; option 1 is still the source; T2's option → `not_found`; null → `invalid_request`.
  - activate A1's draft: it is active, the old one archived; again → no-op; reactivate the archived one → swaps back; T2's plan → `not_found`; null → `invalid_request`.
  - macro_targets upsert as T1: inserting `(a1, '2026-12-14', training/rest)` twice with `on conflict (athlete_id, effective_on, day_type) do update` leaves 2 rows with the second values.
  - as A1: copy, duplicate and activate of his own rows → `not_found`; his plan count unchanged.
- [ ] **Step 2:** `flock … sh -c 'npm run db:reset && npm run db:test'` → 10_meal_builder fails (functions/columns missing).
- [ ] **Step 3: Write the migration** (drop columns, update `meals` table comment; add `factor_max` + check + comments; the three functions with comments and grants), and update 05/06/07.
- [ ] **Step 4:** `flock … sh -c 'npm run db:reset && npm run db:test'` → all pass; `flock … sh -c 'npm run db:types'`; app checks pass.
- [ ] **Step 5:** Update `docs/schema-v1.md` and `CLAUDE.md`; commit `feat(db): meal builder functions, swap ranges, no typed meal targets`.

### Task 2: Pure nutrition logic

**Files (all in `src/features/nutrition/`, each with a `.test.ts` next to it):**
- `decimal.ts` — `parseDecimal(text: string): number | null` (trimmed, "12,5" or "12.5", at most one separator, non-negative; null for "", "abc", "1,2,3", "-1").
- `macros.ts` — types `Macros = { protein: number; carbs: number; fat: number }`, `ItemForMacros = { amount: number; amount_unit: string; food: { protein_g: number; carbs_g: number; fat_g: number; unit_grams: number | null } }`; `kcal(m)`, `itemGrams(item)`, `optionMacros(items)`, `sumMacros(list)`, `diffMacros(a, b)` (a − b), `firstOption<T extends { position: number; created_at: string; id: string }>(options): T | null`, `sortOptions(options)`, `mealTarget(meal: { meal_options: (Option & { meal_option_items: ItemForMacros[] })[] }): Macros`, `dayTotals(meals): { training: Macros; rest: Macros }` (training = day_type all|training, rest = all|rest), `latestTargets(rows): { training: Row | null; rest: Row | null }` (max `effective_on` per day type).
- `food-search.ts` — `visibleFoods(rows, { query, showArchived })`: matches name or brand with `normalizeForSearch` (reused from `@/features/library/exercise-search`), sorted by name (es).
- `food-form.ts` — `foodFormSchema` (Zod; values are strings as typed): name 1–200 trimmed, brand ≤200 optional, P/C/F `parseDecimal` 0–100, unit name and unit grams both or neither, grams > 0 and ≤ 99999.99. Output `FoodInput = { name; brand: string | null; protein_g; carbs_g; fat_g; unit_name: string | null; unit_grams: number | null }`. Error messages are `nutrition.foodForm.errors.*` keys.
- `item-form.ts` — `itemFormSchema(food: { unit_grams: number | null } | null)`: food required, amount `parseDecimal` > 0 and ≤ 99999.99, unit 'g' | 'unit' ('unit' only with `unit_grams`). Output `{ foodId; amount; amountUnit }`.
- `swap-form.ts` — `parseSwapForm(values)`: group in carbs|protein|fat, from ≠ to (both required), factor > 0 and ≤ 999.999, factorMax blank → null else ≥ factor, note trimmed or null. `formatFactor(factor, factorMax, locale)`: "×1,5", "×1,2–1,3"; equal values show one number. `groupSwaps(rows)` → `{ carbs, protein, fat }` arrays sorted by from-food name then to-food name.
- `nutrition-errors.ts` — `NutritionError` class and `nutritionErrorKey(error)`: network → `errors.network`; `23503` → `nutrition.errors.hasLogs`; `23505` with `food_swaps` in the message → `nutrition.errors.swapExists`, with `one_active` → `nutrition.errors.otherActive`; `23514` message `food_has_no_unit` / `food_unit_in_use` → those keys; P0001 `not_found` / `invalid_request`; `42501` → `nutrition.errors.forbidden`; else `errors.unknown`.

Key assertions (exact values):
- `kcal({protein: 30, carbs: 60, fat: 15}) === 495`.
- `itemGrams({ amount: 2, amount_unit: 'unit', food: { unit_grams: 60, … } }) === 120`; macros of that item with food 12.5/0.7/9.5 per 100 g = `{15, 0.84, 11.4}` (toBeCloseTo).
- `firstOption` picks the lowest position; on equal positions the earlier `created_at`; then the smaller id.
- `dayTotals`: meals all(10/20/5), training(0/40/0), rest(5/0/0) → training `{10, 60, 5}`, rest `{15, 20, 5}`; a meal without options counts 0.
- `diffMacros({10,20,5},{10,24,5})` → `{0, -4, 0}`.
- `parseSwapForm` with factor "1,3", factorMax "1,2" → error `factorMaxBelow`; `formatFactor(1.2, 1.2, 'es') === '×1,2'`, `formatFactor(1.2, 1.3, 'es') === '×1,2–1,3'`, `formatFactor(1.5, null, 'en') === '×1.5'`.
- `visibleFoods` finds "Plátano" with "platano", by brand, hides archived unless asked.

- [ ] Write the tests; run `npx vitest run src/features/nutrition` → fail; implement; pass; `npm run lint && npm run typecheck`; commit `feat: nutrition macro arithmetic, forms and error keys`.

### Task 3: Food library and swap table screens

**Files:** `src/features/nutrition/nutrition-api.ts` (keys, reads, writes, `useNutritionMutation`), `foods-page.tsx` (`FoodsPage`), `food-dialog.tsx`, `swaps-page.tsx` (`SwapsPage`), `swap-dialog.tsx`; `src/app/router.ts` (`trainer/foods`, `trainer/foods/swaps`, `trainer/meal-plans/:mealPlanId`), `src/app/routes/home.tsx` (link "Alimentos"), both locales.

**Interfaces — Produces (in `nutrition-api.ts`):**
- `nutritionKeys = { all: ['nutrition'], foods(trainerId), swaps(trainerId), athletePlans(trainerId, athleteId), allPlans(trainerId), plan(planId, trainerId), targets(trainerId, athleteId) }`.
- `useFoods()`, `useSwaps()`; `createFood({ trainerId, food })`, `updateFood({ id, food })`, `setFoodArchived({ id, archived })`.
- `saveSwap({ trainerId, id: string | null, swap })`: with an id, update; without, `upsert` on `from_food_id,to_food_id` with `archived_at: null` — but only after the caller has checked there is no active swap for the pair (the page refuses with `nutrition.errors.swapExists`).
- `setSwapArchived({ id, archived })`.
- `useNutritionMutation(write)` invalidates `['nutrition']` on settle.

- [ ] Foods page: search, "show archived", list (name, brand, P/C/F per 100 g, kcal, unit), add/edit in a dialog (RHF + `foodFormSchema`, hint "g / ml"), archive/restore; link to swaps.
- [ ] Swaps page: grouped by nutrient group, rows "From → To ×1,2–1,3" + note; add/edit dialog (food selects show non-archived foods, plus the current ones when editing), archive/restore, show archived toggle.
- [ ] App checks pass; commit `feat: food library and swap table screens`.

### Task 4: Meal plans on the athlete page and the meal plan builder

**Files:** `nutrition-api.ts` (plan reads/writes), `meal-plans-section.tsx` (`MealPlansSection`, used in `src/features/athletes/athlete-page.tsx`), `copy-plan-dialog.tsx`, `meal-plan-page.tsx` (`MealPlanPage`), `meal-section.tsx`, `option-card.tsx`, `item-dialog.tsx`, `totals-panel.tsx`, `target-dialog.tsx`; `src/features/athletes/next-monday.ts` (export `toIsoDate`); both locales.

**Interfaces — Consumes:** Task 1 RPCs; Task 2 `macros.ts`, `item-form.ts`, `nutrition-errors.ts`; `NameDialog`, `ConfirmDialog`, `IconButton`, `Loading`, `LoadError` from `@/features/builder/builder-ui`; `moveUpdates`, `nextPosition` from `@/features/library/category-order`.

**Produces (in `nutrition-api.ts`):**
- `useAthleteMealPlans(athleteId)`, `useAllMealPlans()`, `useMealPlan(planId)` (tree: plan → meals → options → items → food, embeds named by the composite FKs, sorted: meals by position/id, options by `sortOptions`, items by position/id), `useMacroTargets(athleteId)` (newest first).
- `createMealPlan({ trainerId, athleteId, name }) → id`, `copyMealPlan({ sourceId, targetAthleteId, name }) → id`, `activateMealPlan(id)`, `archiveMealPlan(id)`, `deleteMealPlan(id)`, `updateMealPlan({ id, name?, guidelines? })`.
- `addMeal`, `updateMeal({ id, name, dayType, notes })`, `moveMeal`, `deleteMeal`; `addOption`, `updateOption({ id, label, notes })`, `duplicateOption(id)`, `moveOption`, `deleteOption`; `addItem`, `updateItem`, `moveItem`, `deleteItem`.
- `saveDailyTargets({ trainerId, athleteId, effectiveOn, note, training, rest })`: one `upsert` of two rows on `athlete_id,effective_on,day_type`, grams rounded to 2 decimals.

- [ ] Athlete page "Nutrición" section: plans (name, status), new plan (NameDialog → open it), copy a plan from any of his athletes (source select grouped by athlete, name "X (copia)"), activate (confirm), archive (active only), delete (drafts only, confirm), open.
- [ ] Builder page: rename, guidelines (dialog with textarea), status badge, back to the athlete; totals panel (training and rest P/C/F/kcal, latest saved target per day type with the difference, "Save as daily target" dialog: date default today, note); meals (add with name + day type, edit name/day type/notes, up/down, delete); per meal its target (option 1) and options; per option label or "Opción N", P/C/F/kcal, difference from option 1 for options 2+, notes, items ("120 g" or "2 × huevo L (120 g)"), edit/duplicate/up/down/delete; items add/edit (dialog with a food search hiding archived foods, amount, unit), up/down, delete; history of saved targets (read-only).
- [ ] Delete errors map through `nutritionErrorKey` (`hasLogs`).
- [ ] App checks pass; commit `feat: meal plans per athlete and the meal plan builder`.

### Task 5: Docs and verification

- [ ] `CLAUDE.md` project structure line for `src/features/nutrition/`.
- [ ] Full check list, `db:reset && db:test`, `db:types` with no diff (under the lock); smoke script with supabase-js as T1 against the local stack (scratch dir), then `db:reset`.
- [ ] Commit `docs: meal builder in CLAUDE.md`.
