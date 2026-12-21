# Step 9 — Athlete meals and daily metrics (offline)

Decided with Noé on 2026-12-17 and 2026-12-18. Shared rules:
`2026-12-18-wave2-shared-design.md`. Data model: `docs/schema-v1.md` (D8,
D9, D10, D12, §4 `meal_logs`, `daily_metrics`). No migration.

## Intent

The athlete stops using the PLAN DIETÉTICO and SEGUIMIENTO DIARIO sheets. On
his phone he sees today's meals from his plan, ticks each one as he eats it
(and which option), checks a swap when he wants to change a food, and logs
his fasted weight, steps, sleep and stress through the day. All of it works
without signal and syncs later.

## Goals

### 1. Comidas (`/meals?on=<date>`)
- **The day:** today by default; arrows for the previous and next day
  (future days read-only: targets and options, no ticks). The date is in the
  URL so a reload keeps it.
- **Day type (Noé's decision: auto + switch):**
  - training when the athlete has a training session with `performed_on`
    on that date (from the step 8 cached sessions, overlay included),
    otherwise rest;
  - a switch "Entreno / Descanso" at the top flips it for that date. The
    override is kept on the device only (localStorage, per user and date,
    entries older than 60 days dropped). It never syncs and never changes
    data.
- **Meals shown:** the active meal plan's meals in `position` order whose
  `day_type` is `all` or matches the day type. A training-only meal ticked
  on a day now shown as rest still appears (with its tick), so a tick is
  never hidden.
- **Ticks of an older plan** (the trainer changed the plan since): shown
  below the active plan's meals in a section "Otras comidas registradas",
  with the meal name, the option and its macros, read only except
  unticking, and counted in the day totals. So the athlete's non-draft meal
  plans are all cached (a few small trees), not only the active one.
- **Each meal:** name, notes, and its options (option 1 first, D9 order:
  `position`, then `created_at`, then id). Each option shows its foods with
  amounts ("g / ml"; unit foods as "2 huevo L (126 g)"), its label and notes,
  and its macros (P/C/F/kcal, computed).
- **Ticking:** a check button on the meal.
  - Ticking writes `meal_logs (athlete_id, meal_id, logged_on,
    meal_option_id)` with option 1 pre-selected; he can change the option by
    tapping another one while the meal is ticked (an upsert of
    `meal_option_id`).
  - Unticking deletes the row (natural key).
  - Past days stay editable (late logging), like training.
- **Swaps (D10):** tapping a food in an option opens the trainer's swaps
  from that food (`food_swaps`, not archived, `from_food_id` = the food):
  target food, amount = the item's grams × `factor` (× `factor_max` for a
  range: "400–450 g"), the nutrient group and the note. When the target food
  has a unit, the unit count too, with the stored `unit_name` as is (no
  plural forms exist): "≈ 1,5 × huevo L (95 g)" (schema-v1 §11). Display
  only: nothing is logged (§8).
- **Day totals:** a summary card with the ticked meals' macros (the chosen
  option, or option 1 when none is chosen) against the day's target:
  the latest `macro_targets` row for that day type with `effective_on` ≤ the
  date, or the plan's own totals when there is none. **Not** `latestTargets`
  as is: it falls back to the earliest future row, which is right for the
  builder but wrong for a past date; add a variant with its own test.
  Shown as eaten / target and the difference, kcal 4/4/9.
- **Guidelines:** the plan's `guidelines` text (hydration, supplements…)
  behind a "Pautas" button.
- **Empty states:** no active meal plan ("Tu entrenador aún no te ha
  asignado un plan de comidas"); a plan with no meals.

### 2. Diario (`/daily?on=<date>`)
- The URL holds the day open in the card (today by default); the week shown
  is that day's week.
- **Today's card:** fasted weight (kg, 2 decimals, Spanish comma accepted),
  steps (whole number), sleep (hours and minutes, stored as
  `sleep_minutes`, 0–1440) and stress (0–10, a row of 11 tap targets or a
  slider; tap again to clear).
  - Each field saves on change (debounced like the set rows) through the
    outbox as an upsert on `(athlete_id, recorded_on)` with only that field.
    Clearing a field sends null. **A row whose fields are all null is kept,
    not deleted:** a delete by natural key could wipe a value set from
    another device or by a trainer correction that this phone hasn't seen
    yet. Empty rows don't change the averages (`avg` ignores nulls).
  - To fill in or fix another day he taps that day in the week list below;
    future days can't be edited.
- **The week:** the seven days of the shown week (Mon–Sun) as rows with the
  four values; tapping a row opens it in the card above. Arrows for other
  weeks.
- **Weekly summary:** for the shown week, the averages (weight 2 decimals,
  steps, sleep h:mm, stress 1 decimal), the number of days with weight, and
  the weight change vs the latest earlier week with a weight — the exact math
  of `daily_metrics_weekly` (rounded averages, difference of the rounded
  values), computed in the client from cached rows plus pending changes.
- **Data cached:** the athlete's `daily_metrics` rows (all; ~365 a year).

### 3. Offline
- The outbox tables, contexts (`meals`, `daily`), the sync status in the
  shell and the cache-update registry come from the base work (shared
  design). This step registers its cache updates and uses them. Same error
  handling, overlay, logout and per-user rules as step 8.
- New cached queries (under `['athlete', userId, …]`): his non-draft meal
  plan trees (meals, options, items with their foods: name, macros per 100 g,
  unit), the trainer's non-archived swaps and the foods they point at, the
  athlete's `macro_targets`, his `meal_logs` (the last 90 days is enough;
  older days show without ticks when offline), his `daily_metrics`.
- The meals screen needs the sessions for the day type: reuse step 8's
  queries where they cover the date; when they don't (a date outside the
  cached blocks), the default is rest.

## Non-goals

Trainer screens (step 11). Editing the plan. Logging which swaps were
applied. Supplements as ticks. Charts. Notifications.

## Anti-goals

- A tick or a typed metric lost offline, or duplicated by a retry.
- A meal ticked yesterday disappearing because today's day type differs.
- Showing macros that don't match the builder's numbers (same functions).

## Testing

- Unit: day type (sessions + override), meals shown per day type, swap
  amounts (range, unit food), eaten-vs-target totals, weekly averages pinned
  to the view's math, sleep h:mm parsing, outbox keys for the two tables.
- pgTAP: none new (no migration); the existing upsert tests cover
  `daily_metrics`. Add a `meal_logs` upsert + delete-by-key test if one is
  missing.
- Browser (build + preview, local stack): tick and untick offline, reload,
  come back online, rows land once; daily metrics typed offline across two
  fields end in one row.

## Left to the builder

Component split, the stress control's look, how options are laid out on a
360 px screen (collapsed options except the chosen or first one is a good
default), the exact debounce.
