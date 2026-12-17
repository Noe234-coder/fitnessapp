# Step 7 — Meal builder: design

Decided with Noé on 2026-12-17, after reading his sheet "PLAN DIETÉTICO"
(structure only; no data in the repo). Data model: `docs/schema-v1.md`
(D8, D9, D10, §4 Nutrition plan, Libraries), changed as listed below.

## Intent

The trainer builds each athlete's meal plan in the app instead of his
PLAN DIETÉTICO sheet. A plan is a list of meals, and each meal has
alternative options made of foods with amounts. Every option's macros are
computed from his food library. He keeps a food library and a swap table
shared by all his athletes. The athlete screens (step 9: meal ticks)
read what this step writes.

## How his sheet works (what the app must keep)

- Meals (Desayuno, Media mañana, Comida, Merienda/Post entreno,
  Intra-entreno, Cena), each with up to 7 options side by side. Each option
  lists foods with an amount in g/ml, or a count for unit foods
  ("Huevo (L)" × 2).
- Every option shows its P/C/F and kcal. **A meal's target is its first
  option's macros**, and the other options are tuned by hand to come close.
- The daily totals are the sum of the meals' first options. The rest day is
  the training day without the intra-workout meal.
- Notes under a meal or under one option ("verdura libre", "puedes cambiar
  el cuscús por pasta").
- RESUMEN: current totals, a supplement list, guidelines text, and a target
  history (date, macros, kcal, note such as "INICIO ETAPA DÉFICIT").
- A food list (~330 foods, macros per 100 g, some unit foods) and a
  directed swap table (EQUIVALENCIAS), whose factors are sometimes ranges.

## Decisions (Noé, 2026-12-17)

1. **Meal targets are not typed:** a meal's target is the macros of its
   first option (lowest `position`). The schema's typed per-meal targets go
   away.
2. **The daily target is the sum of the meals**, shown for training days
   (meals with `day_type` 'all' or 'training') and rest days ('all' or
   'rest'). The target history (`macro_targets`) keeps dated snapshots: the
   trainer saves the plan's current totals with a note when a phase changes.
3. **Swaps take a factor range:** `factor` (the minimum, or the only value)
   and an optional `factor_max`. The athlete sees "120–130 g". Oil
   adjustments and other tips go in `note`.
4. **Fruit portions stay as text for now:** a "Porción fruta grande" food
   with its macros, and the per-fruit gram list in the plan's `guidelines`.
   A proper portion feature is after the MVP.

## Goals

1. **Food library** (`/trainer/foods`): list, search, add, edit and archive
   foods: name, brand, protein/carbs/fat per 100 g, an optional unit
   (name + grams). kcal is shown, computed as 4/4/9. The form says "g / ml".
2. **Swap table** (`/trainer/foods/swaps`): grouped by nutrient group
   (carbs, protein, fat). Add, edit and archive a swap: from food, to food,
   factor or range, note. It shows "×1,5" or "×1,2–1,3".
3. **Meal plans per athlete**: on the athlete page (step 6), a "Nutrición"
   section lists the athlete's meal plans (draft / active / archived). From
   there the trainer can:
   - create an empty plan;
   - copy a plan from any of his athletes (this athlete included) as a new
     draft;
   - activate a plan, archive it, or delete a draft that has no logs.
4. **Meal plan builder** (`/trainer/meal-plans/:mealPlanId`):
   - Plan: rename it and edit the guidelines (free text: hydration, weigh
     food raw, supplements, fruit portions).
   - Meals: add, rename, reorder (up/down), delete, set the day type
     (all / training / rest), add notes.
   - Options per meal: add, give a label, add notes, reorder, delete.
     **Duplicate an option**, which is the usual way to make the next one.
   - Items per option: pick a food (search), an amount, and a unit (g, or
     "unit" for foods that have one); reorder; delete.
   - Every option shows P/C/F/kcal. The meal header shows its target
     (option 1). Options 2+ show their difference from option 1 (e.g.
     "C −4 g").
   - A totals panel: training day and rest day P/C/F/kcal, and the latest
     saved target with the difference.
   - "Save as daily target": writes two `macro_targets` rows (training,
     rest) with the current totals, a date (default today) and a note. A
     history list shows the saved rows (date, day type, P/C/F, kcal, note).
5. The home page gets a "Alimentos" link for trainers. The athlete page
   gets the "Nutrición" section.

## Non-goals

- The athlete's meal screen and meal ticks (step 9).
- Importing his foods and plans (step 5).
- Meal templates: plans are individual (D4). Copying another athlete's
  plan covers reuse.
- Fruit portions as data, structured supplements, per-food images.
- His sheet's "+1 g" fudge on the totals, and leaving the intra-workout
  meal's protein and fat out of the daily total. The app computes the real
  sum (deliberate difference).
- The weekly 6/1 weighted average row (MEDIA).
- Offline for these screens (trainer screens assume online).

## Anti-goals

- A plan that shows macros that don't match its foods. Everything is
  computed from items × foods (the `meal_option_macros` view, or the same
  formula in the client); nothing is typed twice.
- A copy that leaks rows across trainers or athletes. The composite FKs
  (D3) must keep rejecting it.
- Two active meal plans for one athlete. Activation is one transaction.
- Half copies: the copy is one SQL function call.

## Approaches

1. **Client-side sequences of table writes for the copy.** Not atomic.
2. **SQL functions called with `rpc()`, security invoker**, for the
   multi-row writes; plain table writes for single rows. This is the step 6
   pattern: atomic, tested with pgTAP, and RLS still applies.
3. **Edge Functions.** They aren't needed (no service-role access) and
   would bypass RLS.

**Picked: 2** (my call; Noé delegated how it is built).

## Database (one new migration, `…_meal_builder.sql`)

- `meals`: **drop** `target_protein_g`, `target_carbs_g`, `target_fat_g`
  and their checks and comments. The hosted tables are empty (checked
  before the push).
- `food_swaps`: **add** `factor_max numeric(6, 3)`, null or ≥ `factor`
  (named check `food_swaps_factor_range_check`), with a comment. `factor`
  is renamed in comments only ("minimum, or the only factor"); the column
  name stays.
- `public.copy_meal_plan(p_source_id uuid, p_target_athlete_id uuid,
  p_new_name text) returns uuid`: deep-copies the plan, its meals, options
  and items into a new **draft** for the target athlete. It sets
  `copied_from_id`, keeps positions, and keeps the source's trainer.
  Security invoker: the caller must be able to read the source and write
  for the target (RLS). It raises `not_found` / `invalid_request` like
  `copy_mesocycle`.
- `public.activate_meal_plan(p_meal_plan_id uuid) returns void`: archives
  the athlete's other active plan from the same trainer and activates this
  one, in one transaction, locking the plan row like `activate_mesocycle`.
- Both: plpgsql, `set search_path = ''`, revoked from public/anon, granted
  to authenticated. New pgTAP file `10_meal_builder.test.sql`:
  - copy contents and ownership;
  - copying across trainers is refused;
  - activation archives the old active plan;
  - an athlete can't call either function on his own plan in a way RLS
    forbids;
  - meta tests stay green.
- `docs/schema-v1.md` updated: D9, D10, the `meals` and `food_swaps`
  table entries, and §7 (one line).
- `src/lib/database.types.ts` regenerated.

## UI rules

- shadcn/ui and the step 6 helpers (`TrainerPage`, `NameDialog`,
  `ConfirmDialog`, `IconButton`, `useBuilderMutation`-style hooks) and the
  React Hook Form + Zod pattern for the larger forms (the food form, the
  item editor).
- i18n for every string (es + en). Numbers use the Spanish decimal comma in
  `es`.
- Macro arithmetic is pure, in its own file with unit tests
  (`option macros`, `meal target`, `day totals` for training and rest,
  differences, kcal 4/4/9, unit amounts × `unit_grams`).
- Foods search reuses the accent-insensitive search of the exercise
  library (`exercise-search.ts` logic, generalised or copied with tests).
- A food that is used can't be deleted (FK restrict). It is archived and
  disappears from pickers, but stays visible where it is already used.

## Calls settled after the builder check (2026-12-17)

- **Editing by status:** active and archived plans stay editable in place,
  and an archived plan can be activated again (as mesocycles in step 6).
  Deleting a meal, option or item that has logs fails at the database and
  shows an error.
- **Saving a target twice on the same date** overwrites that date's rows:
  an upsert on `(athlete_id, effective_on, day_type)`. The history list is
  read-only.
- **Duplicating an option** is a third SQL function in the same migration,
  `public.duplicate_meal_option(p_meal_option_id uuid) returns uuid`. It
  copies the option and its items in one transaction, placing the copy
  right after the source.
- **Archived swaps:** the `(from_food_id, to_food_id)` unique key covers
  archived rows. Adding a pair that was archived restores that row with
  the new values instead of inserting a new one.
- **Archived foods:** a copied plan keeps the foods it uses, even archived
  ones. Pickers hide archived foods.
- **Option 1** is the lowest `position`, with ties broken by `created_at`.
  Differences and totals are computed from unrounded grams and rounded only
  for display.
- **Existing pgTAP tests** that use the dropped meal target columns
  (`05_nutrition_plans`, `06_athlete_logs`, `07_views`) are updated in the
  same change.
- **Release order:** the migration is pushed to the hosted database before
  the merge to `main`. Step 8 also changes `src/lib/database.types.ts`, so
  whichever step merges second regenerates it after rebasing.

## Left to the builder

File layout under `src/features/nutrition/` (or `foods/` +
`meal-plans/`), component split, query keys, and how the totals panel
looks on a phone (sticky footer or a section at the top).
