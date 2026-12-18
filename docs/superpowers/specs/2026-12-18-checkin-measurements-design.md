# Step 10 — Weekly check-in and body measurements (offline)

Decided with Noé on 2026-12-17 and 2026-12-18. Shared rules:
`2026-12-18-wave2-shared-design.md`. Data model: `docs/schema-v1.md` (D11,
D12, §4 `weekly_checkins`, `body_measurements`, §11 step 10). No migration.

## Intent

The athlete stops filling the FORMULARIO and MEDIDAS sheets. Once a week he
answers the check-in on his phone in a minute, by tapping answers, and every
few weeks he enters his measurements. Both work offline.

## Goals

### 1. Check-in (`/checkin?week=<monday>`)
- **The week:** picked by the day (schema-v1 §11): Friday to Sunday → this
  week's Monday; Monday to Thursday → last week's Monday. He can change it
  with arrows (any past week; not a future week). The title says which week
  it is about ("Semana del 8 al 14 dic").
- **The questions, in the FORMULARIO order, grouped:**
  - Entrenamiento: training adherence (4 buckets), recovery, can progress,
    energy, motivation, training notes (text).
  - Nutrición: diet adherence (4 buckets), satiety (1–5 with the five
    labels), diet satisfaction, diet notes (text), and "¿por qué no?" (diet
    missed reason, text) shown when diet adherence is below 100%.
  - Descanso: sleep quality.
  - Mensaje para tu entrenador (text).
- **Answers are tap targets** (one row of chips per question, the labels
  from i18n, codes from §4), tap again to clear. Every answer is optional.
- **Draft, then send:**
  - While he fills it in for the first time, the answers are a draft kept on
    the device (the base work's Dexie `drafts` table, kind `checkin`, key =
    the week), not sent: the trainer should not see a half-filled check-in.
  - When a row for that week is already cached (sent from another device),
    the screen opens it as sent instead of a draft.
  - "Enviar" writes the **answered fields only** (plus the key) through the
    outbox (upsert on `athlete_id, week_starts_on`) and clears the draft. So
    a first send from a phone that hasn't seen another device's row never
    erases answers with nulls.
  - A sent check-in shows "Enviado" (or "Pendiente de enviar" while its
    outbox entry waits) and stays editable: changes are sent with
    "Guardar cambios" (only the changed fields).
  - Leaving with an unsent draft keeps it; coming back restores it.
- **Text fields:** trimmed; an empty text is null. Max length 2000 (client
  only; the table has no limit, so no migration).
- **History:** a list of his earlier check-ins (week and a one-line summary)
  under the form; tapping one opens it.

### 2. Measurements (`/checkin/measurements?on=<date>`)
- **Form for a date** (today by default; a date picker for another day):
  chest, biceps L/R, upper abdomen, navel, hip, glute, quad L/R, calf L/R,
  neck — cm, 1 decimal, Spanish comma accepted, all optional, > 0.
- **Hints from the trainer's instructions** under the fields (from the column
  comments, in i18n): measure contracted except the glute; hip 2 cm below
  the navel.
- **Save:** "Guardar" writes the row through the outbox (upsert on
  `athlete_id, measured_on`, changed fields only). Unlike daily metrics this
  form saves on the button, because the values are entered in one sitting.
  A saved date has a "Borrar" button (with a confirmation) that deletes that
  date's row by natural key; saving with every field empty is refused with a
  message instead.
- **History:** a table of his measurements by date (newest first), with the
  change vs the previous measurement per site, and the **body fat %** per
  date when it can be computed: the US Navy inch formula of D11, from `sex`
  and `height_cm` (his `athlete_profiles` row, cached) and that date's neck,
  navel (and hip for women); "—" otherwise, with a one-line explanation when
  sex or height is missing ("Tu entrenador aún no ha registrado tu altura").
  Computed in the client, pinned by a test to `body_fat_estimates`.

### 3. Offline
- New outbox tables: `weekly_checkins` (key `athlete_id, week_starts_on`),
  `body_measurements` (key `athlete_id, measured_on`).
- New cached queries under `['athlete', userId, …]`: his check-ins (all), his
  measurements (all), his `athlete_profiles` row.
- The outbox tables, contexts (`checkin`, `measurements`), the sync status
  in the shell, the cache-update registry and the drafts table come from the
  base work (shared design).
- The check-in draft is device-only state, separate from the outbox. The
  logout confirmation counts it (base work); confirming clears it. Any
  other sign-out keeps it for that user.

## Non-goals

The trainer's view and the "reviewed" mark (step 11; the athlete does not
see it in this step). Custom questions per trainer. Photos. Charts.
Reminders.

## Anti-goals

- A half-filled check-in reaching the trainer.
- Losing a draft or a sent check-in offline.
- A body-fat number that differs from the server view's.

## Testing

- Unit: week picking by weekday (Fri–Sun / Mon–Thu, both edges), draft →
  row conversion (empty text → null, only changed fields on edit), the
  "missed reason" visibility rule, body fat (men and women, missing inputs,
  pinned to the view on fixed numbers), measurement parsing, change vs the
  previous measurement, outbox keys.
- pgTAP: none new unless a gap appears in the existing upsert tests for these
  two tables (add an upsert test for `weekly_checkins` and
  `body_measurements` if missing).
- Browser (build + preview, local stack): a check-in drafted offline, sent
  offline, reload, back online → one row; edit after sending → one update.

## Left to the builder

Component split, the chip layout on a 360 px screen, where the draft is
stored, the history's look.
