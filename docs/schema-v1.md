# FitnessApp — Schema v1

> **APPROVED 2026-11-10.** Not applied anywhere yet. Written 2026-11-09 (roadmap step 2a), reviewed with Noé on 2026-11-10 (D1–D12 and §5–6, one choice at a time).
> **Revised 2026-11-16** with the trainer's answers: technique codes (partials became a technique), full check-in options, trainer corrections of logs, women's hip measurement.
> **Revised 2026-11-17:** log integrity rules (`set_logs.training_day_id`, `on delete no action` from logs to plans, immutable ownership columns and session keys, no kind change on a logged day) and two view rules ("today" is `current_date`; when the body-fat estimate is null).
> **Revised 2026-12-17 (step 7, meal builder):** a meal's target is its first option's macros, no typed meal targets (D9); swap factors can be a range (`food_swaps.factor_max`, D10).
> **Revised 2026-12-18 (step 11, trainer review):** `checkin_reviews` (the trainer's "reviewed" mark, one per check-in per trainer) the RPC `mark_checkin_reviewed()` and the view `athlete_last_activity`.
> This document is the reference for the migrations of step 2b. Inputs: decisions.md, trainer-workflow.md, reference-oct28-schema.md.
> Open items that don't block the migrations are in §9; notes for later steps are in §11.

## 1. Overview

26 tables in five groups, plus five read-only views.

```
Identity        profiles · trainers · trainer_athletes · invitations · athlete_profiles
Libraries       movement_categories · exercises · foods · food_swaps        (owned by a trainer)
Training plan   mesocycles → training_days → day_exercises → exercise_prescriptions → prescribed_sets
                (templates and athletes' mesocycles share these tables)
Nutrition plan  meal_plans → meals → meal_options → meal_option_items  ·  macro_targets
Athlete logs    training_sessions → set_logs · meal_logs · daily_metrics · body_measurements · weekly_checkins → checkin_reviews
```

| Group | Trainer | Athlete |
|---|---|---|
| Libraries | create/edit his own | read his trainer's; after the link ends, only rows used in his own plans |
| Training templates | create/edit his own | no access |
| Plans (training + nutrition) | create/edit for his active athletes | read own (also after the link ends) |
| Logs | read his active athletes' | create/edit/delete own while he has an active trainer, offline; read own always |
| Identity | through Edge Functions / SQL only | read linked people; edit own name and language |

A trainer can also be his own athlete (D1): he then has both columns' rights on his own data.

## 2. Naming and conventions

- Tables: plural snake_case (`exercises`). Columns: singular snake_case.
- Primary key: `id uuid default gen_random_uuid()`. The client may send its own UUID (offline writes). Tables keyed by the user id instead: `profiles.id`, `trainers.profile_id`, `athlete_profiles.athlete_id`.
- Foreign keys: `<singular>_id` (`exercise_id`, `meal_option_id`).
- Every table has `created_at` and `updated_at` (timestamptz, not null, default now()). One shared trigger function (`private.set_updated_at()`) keeps `updated_at` current; every table has the trigger. The client never sets `updated_at`.
- Timestamps end in `_at` (timestamptz). Calendar dates end in `_on` (date).
- Units go in the column name: `_kg`, `_cm`, `_g`, `_minutes`, `_pct`.
- Booleans: `is_…`. Ordering: `position smallint`.
- Fixed vocabularies: `text` plus a named check constraint, not Postgres enum types. An enum value can't easily be removed or renamed; a check constraint is replaced in one migration.
- **Stored values of fixed vocabularies are stable English codes** (`slight_soreness`, `gt_80`, `very_high`). The Spanish/English labels live in i18n, never in the database. That keeps the English UI translatable and lets a label be reworded without rewriting rows.
- Library rows are never hard-deleted once used: they get `archived_at`, and foreign keys from plans use `on delete restrict`.
- Every table and column gets a `comment on`.
- Schemas: `public` is exposed through the API. `private` holds RLS helper functions and triggers and is not exposed.
- Policy names say who can do what: `"athletes read own rows"`, `"trainers manage their athletes' plans"`.
- Migration file names: `<timestamp>_<verb>_<subject>.sql`, e.g. `…_create_training_plans.sql`.

## 3. Design choices

### D1 · A trainer is a row in `trainers`, not a role enum
- One person can be a trainer and also another trainer's athlete. Adding trainers later means adding rows, not changing the schema.
- **A trainer can be his own athlete** (approved 2026-11-10): there's no `trainer_id <> athlete_id` check on `trainer_athletes`. His self-link is created with SQL, like his `trainers` row (he can't invite himself by email).
- No admin role in v1. The trainer row is created once with SQL; there's no UI for it in the MVP.
- **Rejected:** a global `user_role` enum on `profiles` (Oct 28). It allows one role per person and mixes identity with permissions.

### D2 · Athletes are linked to a trainer through `trainer_athletes`
- One active link per athlete (partial unique index). Ended links are kept, with `ended_at` set.
- Logs belong to the athlete only, so an athlete who changes trainer keeps his history.
- Access follows the **active** link: the new trainer can read the **whole** history (approved), the old trainer loses access immediately.
- **A former athlete (no active link) keeps read-only access:** he reads his logs and his old plans, including the names of the exercises, categories and foods those plans use (extra library select policy). He can't create, edit or delete logs.

### D3 · Ownership keys are copied down every tree (kept from Oct 28)
- Every plan row carries `athlete_id` and `trainer_id`. Every log row carries `athlete_id`. Training plan rows also carry `is_template` (D4).
- Children use composite FKs to their parent, so a child can never point at another athlete's or another trainer's row.
- Plans reference library rows with `(exercise_id, trainer_id)` and `(food_id, trainer_id)`, so a plan can only use its own trainer's exercises and foods.
- **Why composite FKs matter, not just RLS:** Postgres checks a foreign key against the parent row without applying RLS. With a plain FK, A1 could insert a set log (passing the `athlete_id = uid` policy) that points at A2's session. The composite FK makes the database reject it. RLS decides who may write a row; the composite FK decides what it may point at.
- **Result:** every policy is a one-column check plus at most one helper. It's boring and uniform on purpose: the same pattern in every table is easy for Claude Code to repeat and easy to review.
- **Trade-off:** a few extra uuid columns per plan row, `unique (id, athlete_id)`-style constraints on parents, and FKs of two or three columns (each indexed). Negligible at 40 athletes. A plan can't be moved to another athlete by editing `athlete_id`; reuse always copies (D4).

### D4 · Training: templates copied per athlete, in the same tables. Nutrition: individual plans.
- A **template** is a mesocycle without an athlete (`athlete_id` null, `is_template = true`). Assigning it deep-copies the whole tree into a new mesocycle for that athlete, which the trainer then individualizes. Editing a template never changes existing copies.
- One copy function covers three cases: template → athlete; an athlete's mesocycle → his next one; any plan → new template ("save as template"). `copied_from_id` keeps the lineage.
- **Why the same tables:** one builder screen, one copy function and one set of policies. Separate template tables would have to stay identical in shape forever.
- **Integrity:** with the default `MATCH SIMPLE`, Postgres skips a composite FK check when any of its columns is null, so templates (null `athlete_id`) need a second FK. Each training child therefore has two:
  1. `(parent_id, trainer_id, is_template)`, always checked: same trainer, and template rows and athlete rows can never be mixed.
  2. `(parent_id, athlete_id)`, checked for athlete rows: same athlete.
- **`is_template` is a generated column:** `is_template boolean generated always as (athlete_id is null) stored`. Nobody can send a wrong value. If Postgres refuses the generated column inside a FK, fall back to a plain column with `check (is_template = (athlete_id is null))`.
- Logs point at plan rows with `(x_id, athlete_id)`; a log's `athlete_id` is never null, so a log can never reference a template row.
- **Rejected:**
  - Separate template tables: five more tables to keep in sync by hand, plus a builder that edits two sets of tables.
  - `MATCH FULL`: it would reject every template row.
  - A "fake athlete" id for templates (e.g. the trainer's own id): collides with D1, where the trainer can be his own athlete.
  - Shared live programs, where edits reach every assigned athlete: contradicts "every plan is individualized".
- **Meal plans** stay individual per athlete; reuse means duplicating a plan. Macros depend on each athlete's weight and phase. Nutrition tables need only one composite FK each.

### D5 · Week-to-week prescription is stored as versions that carry forward
- `exercise_prescriptions (day_exercise_id, from_week)` holds the sets for one exercise. A version applies from `from_week` until a later version exists. Week W uses the version with the largest `from_week ≤ W`:
  ```sql
  select distinct on (day_exercise_id) *
  from exercise_prescriptions
  where from_week <= :week
  order by day_exercise_id, from_week desc;
  ```
- Every day exercise gets a week-1 version when it's added.
- **Why:** his mesocycles are open-ended (24 week slots, 15+ used), and changes are occasional. Storing every week explicitly would force someone to create next week's rows every week, or the athlete would open the app to an empty day. With versions, he only records changes.
- **Confirmed 2026-11-10:** he does one-off weeks (deloads, test weeks) regularly, so the builder needs "only this week" (§11). Edits apply from the current week on; past weeks keep their targets (§11).
- **Trade-off:** "the plan for week W" needs a small lookup instead of a plain filter. The athlete's phone caches all versions for the active mesocycle (a few hundred rows) and resolves any week offline.
- **Rejected:** one row per week (dense storage); one prescription per mesocycle (Oct 28; it can't express week-to-week changes).

### D6 · Weeks, sessions and day status
- An athlete's `mesocycles.starts_on` must be a Monday. Program week N is the calendar week starting `starts_on + 7·(N−1)`.
- A session stores `program_week` and `performed_on`. Storing the week keeps history correct if `starts_on` is moved later (a holiday pause), and the phone sets it when the session is created, so a session synced late still lands in the right week.
- One session per training day per program week: `unique (training_day_id, program_week)`. Confirmed: an athlete never does the same day twice in one week.
- **Day status is derived, never stored**, per training day and past program week: no session → **skipped**; a session with sets but `completed_at` null → **incomplete** (logged sets stay visible); `completed_at` set → **done**. Judged by program week number, not by date, so a paused week (after moving `starts_on`) is never shown as skipped.
- **Why derived:** stored "skipped" rows need a writer every Monday (a scheduled job, or the client, with duplicates and offline delays). Derived is always correct and costs nothing to sync.
- **Rejected:** storing skipped rows; weekday pinning (earlier decision).

### D7 · Warm-up/mobility is a non-logged day of the mesocycle
- `training_days.kind = 'warmup'`, at most one per mesocycle (partial unique index). It uses the same tables as a training day (library exercises, versioned prescriptions, `target_effort` null). It's shown before every session and is never logged or counted as skipped.
- **A trigger on `training_sessions` rejects a session whose training day has `kind = 'warmup'`** (a foreign key can't check a column's value).
- **Why a day:** the routine is the same for every training day of a block (his single MOVILIDAD tab). Attaching it to each day would mean entering it five times.

### D8 · Foods store macros per 100 g, with an optional unit
- `foods` stores protein, carbs and fat per 100 g, plus an optional unit (`unit_name` such as "huevo L", and `unit_grams`; both set or both null). Option items use grams or units; 'unit' is allowed only for foods with `unit_grams` (trigger).
- **Why:** EU labels must declare values per 100 g, so that's what the trainer types, and one formula covers every calculation. "Huevo (L) × 2" still works (2 × `unit_grams`).
- **kcal = 4·P + 4·C + 9·F everywhere** (targets, meals, options) and is never stored. **Verified 2026-11-10:** his current RESUMEN targets match 4/4/9 exactly. His older history rows were typed by hand and differ by up to ~16 kcal (rounding).
- Foods are raw values (his guideline: weigh raw). Something prescribed cooked is its own food row.
- **Liquids: ml is treated as g** (labels are per 100 ml; ~3% error for milk). The UI shows "g / ml". **Rejected:** an 'ml' unit with a density per food.

### D9 · Daily macro targets keep a history; a meal's target is its first option
- `macro_targets` has one row per athlete, effective date and day type (training or rest), with P/C/F and a note ("superávit → déficit"). The current target per day type is the latest row with `effective_on ≤ today`, looked up independently, so changing only training days writes one row. It belongs to the athlete, not the meal plan, because his history spans plan changes.
- **Revised 2026-12-17 (step 7):** a meal has no typed target. **Its target is the macros of its first option** (lowest `position`, ties by `created_at`), computed from the items, as in his sheet, where the other options are tuned by hand to come close. Each meal has a `day_type` ('all', 'training' or 'rest'). The intra-workout meal is 'training'; every other meal is 'all'.
- The plan's daily totals are the sum of its meals' targets, for training days (meals 'all' or 'training') and rest days ('all' or 'rest'). The builder's "save as daily target" writes them to `macro_targets` (two rows, an upsert on the natural key: saving twice on one date overwrites it), and shows the difference between the plan and the current target (the latest row with `effective_on ≤ today`; when only future rows exist, the earliest of them, with its date).
- The bodyweight and g/kg columns of his history table are **computed** from `daily_metrics` (average of the 7 days before the effective date), not typed. No data → shown as "—".

### D10 · Swaps come from the trainer's table: directed, factor applied to grams
- `food_swaps (from_food, to_food, factor, factor_max, nutrient_group carbs/protein/fat)`, unique per pair (archived rows included: re-adding an archived pair restores it). "Equivalente" = factor 1.
- **A factor can be a range** (added 2026-12-17, step 7): `factor` is the minimum, or the only value; `factor_max` (null or ≥ `factor`) the maximum. The athlete sees "120–130 g". Oil adjustments and other tips go in `note`.
- **One table per trainer, shared by all his athletes** (confirmed 2026-11-10).
- Directed: A→B ×1.25 doesn't imply B→A ×0.8, because his factors are hand-tuned. No chaining (A→B + B→C doesn't create A→C).
- **Rejected:** computing swaps from macros (matches one macro, drifts on the others; overrides his judgment).
- The athlete applies a swap on screen. v1 logs which option was eaten, not which swaps were applied.

### D11 · Measurements and check-ins use fixed columns
- `body_measurements` has his MEDIDAS sites plus `neck_cm`. His measuring instructions ("contracted, except glute", "hip 2 cm below the navel") go in the column comments and UI hints.
- `weekly_checkins` mirrors his FORMULARIO questions; every fixed answer is a text code plus a check constraint (§2: English codes, labels in i18n). **Adherence answers are buckets, not numbers** ('100', 'gt_80', 'gt_50', 'lt_50').
- `week_starts_on` is the Monday of the week the check-in is **about**.
- **Body fat = US Navy formula, inch version** (verified 2026-11-10 against his calculator: it uses waist, neck and height only; weight is shown but unused). Computed in a view from `sex` and `height_cm` (`athlete_profiles`), converting cm to inches:
  - men: 86.010·log10(waist − neck) − 70.041·log10(height) + 36.76, with **waist = `navel_cm`**;
  - women: 163.205·log10(waist + hip − neck) − 97.684·log10(height) − 78.387, with **waist = `navel_cm`** and **hip = `hip_cm`** (his "cadera", 2 cm below the navel; confirmed 2026-11-16). This is not the Navy's own hip definition (the widest point of the glutes), so results can differ from other Navy calculators.
- **Why fixed columns:** typed, validated, plain tables for the trainer. His check-in has had the same questions from week 85 to 108; adding one later is a ~10-minute migration.
- **Rejected:** configurable forms or key-value measurements. Only worth it if a second trainer needs different questions.

### D12 · Offline writes use client UUIDs and natural keys
Each athlete table has a natural unique key. The outbox upserts on that key, so a retry, a second device or a reinstalled app updates the same row instead of creating a duplicate.

| Table | Upsert key |
|---|---|
| daily_metrics | athlete_id, recorded_on |
| meal_logs | athlete_id, meal_id, logged_on |
| training_sessions | training_day_id, program_week |
| set_logs | training_session_id, day_exercise_id, set_number |
| body_measurements | athlete_id, measured_on |
| weekly_checkins | athlete_id, week_starts_on |

- An upsert needs select, insert and update policies: Postgres checks all three for `insert … on conflict do update`.
- **Session ids are deterministic: UUID v5 of `(training_day_id, program_week)`** with a fixed namespace constant in the repo (decided 2026-11-10). Sessions have children (set logs); with random ids, two devices creating the same session offline would leave one device's set logs pointing at an id that doesn't exist. Other log tables have no children: **since wave 2 (2026-12-18) their upserts send no `id`**; the server default creates it and the client knows those rows by natural key only. (Step 8 sent a random v4 id, which an upsert landing on another device's row would have rewritten.)
- The hosted database runs Postgres 17.11, which has no built-in UUID v7; v4 is fine.

## 4. Tables

Columns are listed without `id`, `created_at` and `updated_at`. "↑" marks the composite FK(s) to the parent described in D3/D4.

### Identity

**profiles** — one per auth user, created by a trigger on sign-up.
`id` (= auth.users.id) · `full_name` · `locale` ('es' | 'en', default 'es').
Users can update only `full_name` and `locale` (column-level grant).

**trainers** — a row means this person is a trainer. Created with SQL; no UI in the MVP.
`profile_id` (pk → profiles).

**trainer_athletes** — who trains whom.
`trainer_id` → trainers · `athlete_id` → profiles · `started_at` · `ended_at` (null = active).
One active link per athlete. No self-link check (a trainer can be his own athlete, D1). `ended_at ≥ started_at`. Written only by the invite flow (Edge Function) or SQL.

**invitations** — record of invites sent.
`trainer_id` · `email` (lowercase) · `expires_at` · `accepted_at` · `accepted_by` → profiles.
Written only by the invite Edge Function (step 4).

**athlete_profiles** — data the trainer keeps per athlete.
`athlete_id` (pk → profiles) · `sex` ('male' | 'female') · `height_cm` · `long_term_goal` · `short_term_goal`.
Written by the athlete's trainer, read by both.

### Libraries

Every library table has `trainer_id` → trainers, `archived_at` and `unique (id, trainer_id)` (target of the composite FKs). Exercises and foods also have `source` ('manual' | 'sheet_import', later 'open_food_facts') and `source_ref` (sheet and row, barcode…).

**movement_categories** — his fixed list (Empuje inclinado, Tracción vertical…).
`name` · `position`. Unique name per trainer. Muscle weights attach here later, for volume analytics.

**exercises** — `name` · `movement_category_id` (nullable, same trainer) · `technique_notes` · `video_url` · `source` · `source_ref`. Unique name per trainer among non-archived rows.

**foods** — `name` · `brand` · `protein_g` · `carbs_g` · `fat_g` (per 100 g; ml treated as g) · `unit_name` · `unit_grams` (both set or both null) · `source` · `source_ref`.

**food_swaps** — `nutrient_group` ('carbs' | 'protein' | 'fat') · `from_food_id` · `to_food_id` (both same trainer, different foods) · `factor` (> 0, applied to grams; the minimum of a range) · `factor_max` (null, or ≥ `factor`) · `note`. Unique (from_food_id, to_food_id).

### Training plan

Every table has `trainer_id`, `athlete_id` (null for templates) and `is_template` (generated, D4).

**mesocycles** — a template, or one athlete's block.
`name` ("7º mesociclo", "Torso/Pierna 5 días") · `starts_on` (a Monday; null for templates) · `status` ('draft' | 'active' | 'archived') · `copied_from_id` → mesocycles (lineage; set to null if the source is deleted).
Checks: templates have no `starts_on`; an active athlete mesocycle has one. One active mesocycle per athlete (templates excluded).

**training_days** — `mesocycle_id` ↑ · `name` ("Torso") · `position` · `kind` ('training' | 'warmup'; at most one warmup per mesocycle).

**day_exercises** — the fixed exercise list of a day.
`training_day_id` ↑ · `exercise_id` (→ exercises, same trainer, on delete restrict) · `position` · `notes` (coach notes for this program, in addition to the exercise's technique notes).

**exercise_prescriptions** — a version of the sets, valid from a given week on.
`day_exercise_id` ↑ · `from_week` (≥ 1). Unique (day_exercise_id, from_week).

**prescribed_sets** — `exercise_prescription_id` ↑ · `set_number` · `target_reps_min` · `target_reps_max` · `is_per_side` · `target_effort` ('rir' | 'failure'; null for warm-up) · `target_rir_min` · `target_rir_max` · `technique` (null, or one of `myo_reps`, `rest_pause`, `drop_set`, `partials`) · `notes`.

He writes the technique in the same cell as the effort. One technique per set; if he ever combines two, `technique` becomes `text[]` in a migration.

How his sheet maps:

| In his sheet | Stored as |
|---|---|
| "5/8" | reps 5–8 |
| "20" | reps 20–20 |
| "8/10 x lado" | reps 8–10, per side |
| "1 A 0" | effort rir, RIR 0–1 |
| "F + P" | effort failure, technique partials |
| effort + a technique in the same cell | effort as above, plus `technique` |

Checks: `target_reps_min ≤ target_reps_max`; the RIR columns are set if and only if effort is 'rir'; `target_rir_min ≤ target_rir_max`; `technique` is null when `target_effort` is null.

### Nutrition plan

Every table has `athlete_id` and `trainer_id` (always an athlete; no templates).

**meal_plans** — `name` ("Volumen") · `status` · `guidelines` (hydration, weigh food raw…, **and his supplement list as free text**: amount and timing) · `copied_from_id` → meal_plans. One active per athlete.

**meals** — `meal_plan_id` ↑ · `name` ("Desayuno") · `position` · `day_type` ('all' | 'training' | 'rest') · `notes` (portions, "verdura libre"). No typed target: the meal's target is its first option's macros (D9).

**meal_options** — `meal_id` ↑ · `position` · `label` · `notes` (recipe idea).

**meal_option_items** — `meal_option_id` ↑ · `food_id` (→ foods, same trainer, on delete restrict) · `position` · `amount` (> 0) · `amount_unit` ('g' | 'unit'). 'unit' is allowed only for foods with `unit_grams`; a trigger checks this.

**macro_targets** — daily targets with history.
`effective_on` · `day_type` ('training' | 'rest') · `protein_g` · `carbs_g` · `fat_g` · `note`. Unique (athlete_id, effective_on, day_type).

### Athlete logs

Every table has `athlete_id`. Logs point into plans with `(x_id, athlete_id)`, so they can never point at a template.

**training_sessions** — `training_day_id` ↑ · `program_week` (≥ 1) · `performed_on` · `completed_at` (null = in progress) · `notes`. Unique (training_day_id, program_week). Id = UUID v5 (D12). Trigger: rejects warm-up days (D7).

**set_logs** — `training_session_id` ↑ · `day_exercise_id` ↑ · `training_day_id` (copied down, D3) · `set_number` · `reps` (`numeric(4,1)`, ≥ 0 in whole or half steps: 11.5) · `weight_kg` · `note` (the athlete's short note on the set, "+ banda", "5+5 por lado": null or 1–200 characters after trimming). One row per set, which is what the later volume and progress features need. Half reps and the note were added in step 8 (`…_set_log_halves_and_notes`).
`training_day_id` has two composite FKs: `(training_session_id, training_day_id)` → training_sessions `(id, training_day_id)` and `(day_exercise_id, training_day_id)` → day_exercises `(id, training_day_id)`. Together they stop a set from belonging to an exercise of another day than its session's.

**meal_logs** — a ticked meal.
`meal_id` ↑ · `logged_on` · `meal_option_id` (null = not specified). Unticking deletes the row.

**daily_metrics** — `recorded_on` · `fasted_weight_kg` · `steps` · `sleep_minutes` (0–1440) · `stress` (0–10). All nullable, because they're filled in through the day.

**body_measurements** — `measured_on` · `chest_cm` · `biceps_left_cm` · `biceps_right_cm` · `upper_abdomen_cm` · `navel_cm` · `hip_cm` · `glute_cm` · `quad_left_cm` · `quad_right_cm` · `calf_left_cm` · `calf_right_cm` · `neck_cm`. All nullable (> 0 when set).

**weekly_checkins** — `week_starts_on` (a Monday; the week the check-in is about).
- Training: `training_adherence` (bucket) · `recovery` · `can_progress` · `energy` · `motivation` · `training_notes`.
- Nutrition: `diet_adherence` (bucket) · `satiety` (1–5) · `diet_satisfaction` · `diet_notes` · `diet_missed_reason`.
- Rest: `sleep_quality`.
- `message_to_trainer`.

Answer codes: the complete lists (confirmed 2026-11-16). Every answer is nullable. Codes are ordered best → worst.

| Column | Codes (es label) |
|---|---|
| training_adherence, diet_adherence | `100` (100%) · `gt_80` (>80%) · `gt_50` (>50%) · `lt_50` (<50%) |
| recovery | `very_good` (Muy buena) · `good` (Buena) · `slight_soreness` (Ligeras agujetas) · `heavy_soreness` (Muchas agujetas) |
| can_progress | `yes_most` (Sí en la mayoría) · `yes_some` (En algunos sí) · `few` (En pocos ejercicios) · `none` (No en ninguno) |
| energy, motivation, diet_satisfaction | `very_high` (Muy alto) · `high` (Alto) · `medium` (Medio) · `low` (Bajo) |
| satiety | smallint 1–5: 1 Tengo muchísima hambre · 2 Tengo hambre · 3 Estoy bien · 4 Me encuentro saciado, perfecto · 5 Me cuesta acabar la comida, es demasiada |
| sleep_quality | `excellent` (Excelente) · `good` (Buena) · `fair` (Regular) · `poor` (Mala) |

Satiety is not a "higher is better" scale: 1 and 5 are both warnings.

**checkin_reviews** (step 11) — the trainer's "reviewed" mark on a check-in.
`weekly_checkin_id` ↑ · `athlete_id` · `trainer_id` → trainers (on delete restrict) · `reviewed_at` (timestamptz, set to the server's `now()` on every insert and update by a trigger; the client never sets it). Unique (weekly_checkin_id, trainer_id): one review per check-in **per trainer**, so after a trainer change the new trainer has his own marks. Composite FK `(weekly_checkin_id, athlete_id)` → weekly_checkins `(id, athlete_id)` (unique constraint added in the same migration), on delete cascade: a deleted check-in takes its reviews. `weekly_checkin_id`, `athlete_id` and `trainer_id` can't change (trigger). The check-in is "updated after the review" when `weekly_checkins.updated_at > reviewed_at`.
- **Why a separate table:** the athlete may update every column of his check-in, so a `reviewed_at` there could be reset or forged by him, and the trainer has no update right on `weekly_checkins` (§5).
- The app marks through **`public.mark_checkin_reviewed(p_weekly_checkin_id, p_seen_updated_at)`** (security invoker, so RLS applies; executable by `authenticated` only). It takes the check-in's `updated_at` the trainer was shown and raises `checkin_changed` when it differs, so a mark never covers an edit he hasn't seen; otherwise it upserts on `(weekly_checkin_id, trainer_id)` and returns `reviewed_at`. Marking again moves `reviewed_at`. Other codes: `invalid_request` (a null argument), `not_found` (no check-in he can read).

Log integrity rules (decided 2026-11-17):
- **FKs from logs to plan rows are `on delete no action`**, not cascade and not restrict. A trainer can't delete a training day, day exercise or meal that has logs. Deleting an athlete still works: no action is checked at the end of the statement, and the cascade from his profile removes his plans and logs together (restrict is checked at once and would break it). Exception: `meal_logs.meal_option_id` is `on delete set null (meal_option_id)`.
- **`meal_logs.meal_option_id` must be an option of that meal:** composite FK `(meal_option_id, meal_id)` → meal_options `(id, meal_id)`.
- **Ownership columns are immutable on update:** a trigger rejects changing `athlete_id` on every log table, and `training_session_id`, `training_day_id` and `day_exercise_id` on `set_logs`.
- **A session's `training_day_id` and `program_week` are immutable too** (same trigger): the session id is a UUID v5 of them (D12), so a second device must find the same row instead of hitting a primary-key error.
- **A training day's `kind` can't change once the day has sessions** (trigger on `training_days`): a logged day turned into a warm-up day would carry logs although warm-ups are never logged (D7), and its derived day status would break.

### Views

All views use `security_invoker = true`, so the caller's RLS applies.
- **meal_option_macros** — P/C/F/kcal per option (items × foods; 4/4/9).
- **macro_targets_current** — current training/rest target per athlete, with kcal and g/kg (from the last 7 days' average weight).
- **daily_metrics_weekly** — weekly averages and change vs the previous week (his SEGUIMIENTO DIARIO).
- **body_fat_estimates** — body-fat % per measurement (Navy, inch version, D11).
- **athlete_last_activity** (step 11) — per athlete, the latest `performed_on`, `recorded_on`, `logged_on`, `measured_on` and check-in `updated_at`, for the trainer's athletes list.
- Day status (done / incomplete / skipped, D6) — a view or a query, decided in step 8.

- **"Today" is `current_date`**, which is UTC on Supabase: in Spain the day changes at 01:00 or 02:00 local time, so the current target may switch 1–2 h late; accepted (decided 2026-11-17). Log dates (`performed_on`, `logged_on`, `recorded_on`, `measured_on`) always come from the device's local date, never from the database.
- **body_fat_estimates returns null** when an input is missing (`sex`, `height_cm`, `neck_cm`, `navel_cm`, and `hip_cm` for women) or when a log argument is ≤ 0.

## 5. RLS strategy

- RLS is enabled, with explicit policies, in the same migration that creates each table. `anon` has no access to anything (revoke plus default privileges).
- Helper functions live in `private` (security definer, `stable`, `search_path = ''`, execute granted to `authenticated` only):

| Helper | Returns |
|---|---|
| `private.is_trainer()` | the caller has a `trainers` row |
| `private.trainer_athlete_ids()` | `setof uuid`: the caller's **active** athletes (includes himself if self-linked) |
| `private.is_athlete_of(trainer_id)` | the caller is an active athlete of that trainer |
| `private.has_active_trainer()` | the caller has an active link |

- Policies use `(select auth.uid())`, and trainer checks use `athlete_id in (select private.trainer_athlete_ids())`. Both run once per query instead of once per row (Supabase's RLS performance pattern). It matters for `set_logs` (~250k rows a year at 40 athletes).

| Tables | Athlete | Trainer |
|---|---|---|
| Libraries | select if `is_athlete_of(trainer_id)`; **plus** select of rows used in his own plans (exercises via day_exercises, their movement categories, foods via meal_option_items) | all if `trainer_id = uid` |
| Training plans | select if `athlete_id = uid` (never templates) | all if `trainer_id = uid and (athlete_id is null or athlete_id in (trainer_athlete_ids()))` |
| Nutrition plans | select if `athlete_id = uid` | all if `trainer_id = uid and athlete_id in (trainer_athlete_ids())` |
| Logs | select if `athlete_id = uid`; insert/update/delete if `athlete_id = uid and has_active_trainer()` | select if `athlete_id in (trainer_athlete_ids())`; update of `set_logs`, `daily_metrics`, `body_measurements` with the same condition (using and with check) |
| profiles | own row + own active trainer | own row + his athletes; update own `full_name`/`locale` only (column grant) |
| athlete_profiles | select own | all for his athletes |
| checkin_reviews | select own (rows about his check-ins) | select, insert, update if `trainer_id = uid and athlete_id in (trainer_athlete_ids())`; no delete |
| trainers, trainer_athletes, invitations | select own rows | select own rows; writes only through the Edge Function (service role) or SQL |

- Permissive policies are ORed, so a self-linked trainer passes the athlete policies on his own rows and the trainer policies on everyone's.
- When a link ends, the old trainer loses read and write on that athlete's plans and logs immediately (the athlete leaves `trainer_athlete_ids()`); his templates are unaffected.
- Athletes can read their trainer's **whole** library while linked: the swap table points at foods outside the plan, and the offline cache needs them. **Trade-off:** athletes can see his full exercise and food lists.
- **Trainer corrections** (decided 2026-11-16): the trainer can update, but not insert or delete, `set_logs`, `daily_metrics` and `body_measurements` rows of his active athletes. He can't write `weekly_checkins`, `meal_logs` or `training_sessions`.
  - The composite FKs stop a correction from moving a row to another athlete or another session.
  - Last write wins against the athlete's outbox, which sends only the fields that changed.
  - No audit trail in v1 (§8).
- The "rows used in his own plans" library policies are added in the plans migrations (they reference plan tables).

## 6. Policy tests (pgTAP, `npx supabase test db`)

Fixtures: trainer **T1** with athletes A1 and A2, one template and a self-link; trainer **T2** with athlete B1; **X**, a former athlete of T1 (link ended); **U**, a user with no links; **anon**.

| Area | Tests |
|---|---|
| Isolation | A1 can't read A2's or B1's rows in any table; athletes never see templates; T1 can't read B1 or T2's templates; U and anon read nothing |
| Write rules | Athletes can't write plans or libraries; T1 can't write athlete logs or plans for B1; a plan can't use T2's exercises or foods |
| FK guarantees | A1's set log pointing at A2's session is rejected (D3); a template day under an athlete mesocycle is rejected, and the reverse; a session on a template day is rejected |
| Triggers | A session on a warm-up day is rejected; an option item in 'unit' for a food without `unit_grams` is rejected |
| Checks | A technique or check-in code outside the lists is rejected; a technique on a warm-up set is rejected |
| Corrections | T1 updates A1's set log, daily metric and measurement; can't update A1's check-in, meal log or session; can't update B1's or X's rows; can't change `athlete_id` to A2 |
| Former athlete X | Reads his logs and old plans with exercise and food names; can't insert, update or delete logs; T1 reads nothing of X |
| Self-link | T1 logs his own session; his own mesocycle is not a template |
| Upsert | The same `daily_metrics` natural key written twice → one row (select + insert + update policies) |
| Check-in reviews (`14_checkin_reviews`) | T1 marks A1's check-in; can't mark B1's or X's, or in another trainer's name; A1 can't insert or update a review and reads his own; after a trainer change T2 marks the same check-in in his own row; the composite FK rejects A2's check-in under A1; marking twice keeps one row and moves `reviewed_at`; a client-sent `reviewed_at` is ignored; deleting the check-in removes its reviews; no deletes; anon has nothing; `mark_checkin_reviewed()` refuses a stale `updated_at` with `checkin_changed` and writes nothing, marks with the shown one, refuses B1's check-in and an athlete, and anon can't execute it; `athlete_last_activity` shows only the caller's visible athletes |
| Meta | Every `public` table has RLS on, a comment on the table and on every column, `created_at`/`updated_at`, and the `updated_at` trigger |

Each migration step adds the tests for the tables it creates; the meta tests cover every table automatically.

## 7. Migration plan (step 2b)

**2b-1** (one session):
1. `…_create_private_helpers` — private schema, `set_updated_at()` trigger function, anon revokes.
2. `…_create_identity` — profiles (+ sign-up trigger), trainers, trainer_athletes, invitations, athlete_profiles, helper functions, RLS.
3. `…_create_libraries` — movement_categories, exercises, foods, food_swaps, RLS.

**2b-2a** (one session):
4. `…_create_training_plans` (+ library "used in own plans" policies for exercises/categories, warm-up partial index, technique codes)
5. `…_create_nutrition_plans` (+ foods "used in own plans" policy, unit trigger, index on `food_swaps (from_food_id, trainer_id)`)

**2b-2b** (one session):
6. `…_create_athlete_logs` (+ warm-up session trigger, check-in codes, trainer correction policies)
7. `…_create_views`

Plus `supabase/tests/database/*.test.sql`, and `supabase/seed.sql` with test-only helpers and a few local fixtures (seed.sql is never pushed to the hosted project).
The copy function for templates and plans is written in step 6 with the builder, with its own test.
Step 6 added it, with the prescription save and activation functions, in `…_create_builder_functions` (`copy_mesocycle`, `save_prescription`, `activate_mesocycle`; tests in `08_builder_functions`).
Step 7 added `…_meal_builder`: the meal target columns dropped, `food_swaps.factor_max`, and `copy_meal_plan`, `activate_meal_plan`, `duplicate_meal_option` (tests in `10_meal_builder`).
When a link ends (`trainer_athletes.ended_at` set, a trainer change), the trigger `archive_plans_on_link_end` (`…_archive_plans_on_link_end`) archives the athlete's active mesocycle and meal plan from that trainer, so the new trainer can activate his own (tests in `09_link_end`).
Step 8 changed `set_logs` in `20261218090000_set_log_halves_and_notes` (after step 7's `…_meal_builder`): `reps` became `numeric(4,1)` in half steps (`set_logs_reps_half_check`) and `note` was added (tests in `11_set_log_halves`).
Step 11 added `…_checkin_reviews`: `checkin_reviews` (with `weekly_checkins (id, athlete_id)` unique and the `set_reviewed_at` trigger), the RPC `mark_checkin_reviewed()` and the view `athlete_last_activity` (tests in `14_checkin_reviews`).
Everything runs on the local stack only. Pushing to the hosted project is a separate step, done after confirmation.

## 8. Not in v1, and where each fits later

- Meal plan templates (individual plans for now; duplicating covers reuse).
- Pushing a template change to athletes who already have a copy (not wanted: plans are individualized).
- Weekly volume per muscle → `exercise_muscles (exercise_id, muscle, weight)`, or weights on `movement_categories`. Sets are already logged one by one.
- Exercise substitution during a session (machine taken) → nullable `performed_exercise_id` on `set_logs`.
- Recording which swaps were applied → `meal_log_swaps`.
- Supplements as a table athletes tick off (free text in `guidelines` for now).
- An audit trail of trainer corrections.
- Per-trainer custom check-in questions or measurement sites.
- Open Food Facts foods → `source = 'open_food_facts'`, `source_ref` = barcode.

## 9. Open items

Only one is open:
- The scope of trainer corrections (`set_logs`, `daily_metrics`, `body_measurements`, §5) is an assumption. If he asks for more, widening it is one policy per table.

Resolved 2026-11-16 (the items asked on 2026-11-10):
- Technique codes for `prescribed_sets.technique`: `myo_reps`, `rest_pause`, `drop_set`, `partials` (§4).
- The full option list of each check-in dropdown (§4).
- He is OK with importing his exercises and notes from the sheets (step 5).
- He wants to correct athletes' logged numbers himself (§5).
- Body fat for women: the hip is `hip_cm` (D11).

Resolved 2026-11-10: kcal = 4/4/9 (D8); body-fat formula = Navy, inch version (D11); swap table is shared per trainer (D10).

## 10. Changes vs decisions.md

All logged in decisions.md on 2026-11-10 ("Schema v1 approved").

## 11. Notes for later steps (UI and client rules decided during the review)

- **Step 5 (seed script):** splits his effort cell into `target_effort` + `technique` (§4).
- **Step 6 (workout builder):**
  - "Only this week": creates version W with the change plus version W+1 restoring the previous sets, unless W+1 already has a version.
  - Edits to the prescription apply from the current week on (new version); weeks already trained keep their targets.
  - `starts_on` defaults to next Monday.
  - The copy function (template ↔ athlete plans) with its own test.
- **Step 7 (meal builder):** show the sum of the meal targets (first options) against the latest saved daily target, with the difference. Show "g / ml" for amounts.
- **Step 8 (athlete week view):** day status done / incomplete / skipped (D6); warm-up shown before every session; a swap that lands on a unit food shows both ("≈ 1,5 huevos L (95 g)"); a "my training" switch so a trainer who is his own athlete can use the athlete screens.
- **Step 9 (meals and daily metrics, done):** the day type is training when a session was performed that date, switchable on the device only; the day's target is the latest `macro_targets` row with `effective_on ≤` that date (never a later one), else the plan's totals; an all-null `daily_metrics` row is kept, never deleted; the weekly summary is computed on the phone with `daily_metrics_weekly`'s math. No migration (test `12_meal_log_upsert`).
- **Step 10 (check-in):** the form picks the week by day — Fri–Sun → this week, Mon–Thu → last week — and the athlete can change it.
- **Step 11 (trainer review):** the trainer can correct set logs, daily metrics and measurements inline (online only).
- **Step 12 (offline):**
  - Session ids are UUID v5 of `(training_day_id, program_week)`; namespace constant in the repo.
  - The outbox sends only the fields that changed (daily metrics are filled through the day).
  - Writes rejected because the athlete's link ended are shown as an error, not retried forever.
