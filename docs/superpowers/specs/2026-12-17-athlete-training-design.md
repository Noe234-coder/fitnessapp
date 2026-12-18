# Step 8 — Athlete week view and set logging, with the offline core

Decided with Noé on 2026-12-17, after reading his sheet "8º MESOCICLO"
(structure only; no data in the repo). Data model: `docs/schema-v1.md`
(D5, D6, D7, D12, §4 Athlete logs), changed as listed below. This step
also builds the offline core planned for step 12 (persisted cache + outbox),
so later athlete screens (steps 9 and 10) reuse it.

## Intent

The athlete stops using the training sheet. On his phone, often at the gym
with weak signal, he opens the app and sees this week's training days and
their status. He taps a day and sees the warm-up, then each exercise with
this week's targets and last week's numbers, and he logs reps and weight
per set. Nothing he types is ever lost: it is saved on the phone first and
sent when there is signal.

## How his sheet works (what the app must keep)

- Weeks side by side. For each set of each exercise the athlete writes
  **reps and weight only**. RIR is never written.
- **Last week's reps and weight sit right next to this week's inputs.**
- The prescription can change week to week (D5), and sets can differ
  within an exercise.
- Logged sets don't always match the prescribed count. Athletes sometimes
  do an extra set or skip one.
- Reps are sometimes halves (11.5). Some loads are written as text
  ("4+15", "5+5"), meaning a band or a per-side load.
- The warm-up (MOVILIDAD) is shown, never logged (D7).
- Progress arrows, records and volume analytics are out of MVP.

## Decisions (Noé, 2026-12-17)

1. **Show last week's numbers** next to each set's inputs.
2. **Half reps + a note per set:** reps accept .5 steps. Weight stays
   numeric (kg). Each set has an optional short note ("+ banda",
   "5+5 por lado").
3. **Offline approach A:** the TanStack Query cache is persisted to
   IndexedDB, and writes go through a Dexie outbox of upserts on natural
   keys (D12). Approach B (a full local database with a sync engine) was
   rejected: about twice the work, and per-table conflict rules that the
   natural-key upserts make unnecessary.

## Goals

### 1. Week view (`/training`)
- **The block in effect for a week** is, among the candidates, the one
  with the latest `starts_on` on or before that week's Monday. The
  candidates are the active block plus the archived blocks whose
  `starts_on` is earlier than the active block's (with no active block, all
  archived blocks). Archived blocks that start on or after the active one
  were superseded (`activate_mesocycle()` archived them when another block
  was activated after them) and are never in effect.
  - The trainer usually activates the next block during the last week of
    the current one. `activate_mesocycle()` archives the old block at once,
    but the week view keeps showing (and logging into) the old block until
    the new block's `starts_on`.
  - Week navigation crosses from one block into the other naturally.
  - The dates and statuses of all his non-draft blocks are cached; the
    trees only of the block in effect this week, the next candidate (if it
    starts later) and the previous one.
- The current program week of a block is
  `W = floor((today − starts_on) / 7) + 1`, using the device's local date.
- Arrows to move to the previous or next week. Previous weeks stay
  editable for late logging. Future weeks are read-only (targets only).
- The day list in `position` order, warm-up excluded. Each day shows its
  status for the shown week (D6):
  - **done**: a session with `completed_at` set;
  - **incomplete**: a session with sets but no `completed_at`. A set row
    with reps, kg and note all empty is not a set: clearing all three
    deletes the row;
  - **pending**: no session, current or future week;
  - **skipped**: no session, past week.

  Status is computed in the client from cached sessions. No new view.
- Empty states: no block yet ("Tu entrenador aún no te ha asignado un
  plan"), or a week before the first block's `starts_on`.
- A small sync indicator: "Todo guardado" / "N cambios pendientes" /
  "Sin conexión" / an error with its reason.

### 2. Day / session screen (`/training/:trainingDayId/week/:week`)
- The warm-up day's exercises first, collapsible, never logged: exercise,
  sets × reps (incl. per side), notes.
- Then each day exercise in order: name (with video link and technique
  notes from the library), the coach's notes, and this week's prescription
  (the effective version for W, D5): per set, the reps range, the effort
  ("RIR 1–2", "Fallo"), and the technique.
- Per set row:
  - the target, the **last-week numbers** and inputs for **reps** and
    **weight (kg)**;
  - a small "nota" button that opens a short text field;
  - **last week** means the most recent earlier program week of this
    mesocycle with a log for this day exercise and set number, labelled
    with its week ("S3: 8 × 60") when it isn't W−1;
  - inputs are numeric, with a decimal keyboard; reps step 0.5, weight
    step 0.25 (any value allowed up to 2 decimals).
- "Añadir serie" adds a set beyond the prescription. A logged extra set
  can be removed. Unlogged prescribed sets are simply left empty.
- A session note (`training_sessions.notes`).
- "Terminar entrenamiento" sets `completed_at`; "Reabrir" clears it.
- The session row is created by the first write: the first set typed, the
  note, or "terminar". Its id is the UUID v5 of
  `(training_day_id, program_week)` (D12), and `performed_on` is the local
  date then.
- Every write is saved on every change (debounced ~500 ms per field).
  There is no "save" button.

### 3. Offline core (`src/lib/offline/` or `src/features/sync/`)
- **Persisted cache:** `@tanstack/react-query-persist-client` with an
  IndexedDB storage. Only **athlete query keys** (prefix `['athlete', …]`)
  are persisted, with a max age of 30 days and a buster that includes the
  user id. Trainer screens stay unpersisted. The athlete's queries:
  - the dates and statuses of his non-draft mesocycles, and the trees of
    the ones around this week (see "Week view": all prescription versions
    and sets, plus the warm-up);
  - the exercise names, notes and video links it uses;
  - his sessions and set logs for those mesocycles (all weeks; a block is a
    few thousand rows at most).

  They use `networkMode: 'offlineFirst'`, so cached data shows at once.
- **Outbox (Dexie):** one IndexedDB database `fitnessapp` with a table
  `outbox`. An entry is `{ id, userId, table, key (natural key values),
  op: 'upsert' | 'delete', patch (changed fields only), createdAt,
  attempts, lastError }`.
  - A new change to the same row (same table + key) is **merged** into the
    pending entry.
  - A delete replaces any pending upsert of that row.
- **Overlay:** the athlete screens show server data with the pending
  outbox entries applied on top. A reload with entries still pending shows
  the athlete's own changes, never older values.
- **Flush:** on app open, on window focus, when the page becomes visible,
  on the `online` event and right after each write. While an entry waits
  after a retryable error and the device is online, again after 30 s, 60 s,
  … at most every 5 minutes. One tab at a time (a Web Lock, when the
  browser has them); each request is aborted after 15 s (then retried).
  - One at a time, in `createdAt` order, so a session always goes before
    its sets.
  - Upserts go through supabase-js `upsert(…, { onConflict: <natural key> })`
    with the key fields plus the changed fields. Deletes go by natural key.
  - After success the entry is removed and the affected queries are
    invalidated.
  - Only while there is a session and the device is online. It never signs
    out on failure (CLAUDE.md auth rules).
- **Errors:**
  - Network errors, 5xx and **401** (an expired token while the refresh
    runs) are retried at the next trigger, with no busy loop.
  - RLS refusals (42501, a write that touched no row), constraint errors
    (23xxx) and other 4xx mark the entry **failed**. It is never retried
    automatically (CLAUDE.md).
- **Dependent entries:**
  - When a session entry fails, the set-log entries of that session (same
    `training_session_id`) are held, not sent.
  - They are shown together with the session as one error group: "Torso,
    semana 3: N cambios sin enviar".
  - **Reintentar** clears the failed state and flushes again.
    **Descartar** deletes the group.
  - A failed set entry on its own gets the same two actions.
- **Logout button:**
  - If the outbox has unsent entries of this user, a confirmation says N
    changes will be lost.
  - Confirming clears this user's outbox entries and the persisted cache.
  - This also fixes the open review note that a second user on the same
    phone could see the first one's cached data.
- **Any other sign-out** (a `SIGNED_OUT` event, or a session that is no
  longer stored):
  - The persisted cache is cleared, but the **outbox entries are kept**,
    tagged with their `userId`.
  - They are flushed and shown only when that same user signs in again.
  - Another user's entries are never sent or shown.
- `updated_at` is never sent: the server trigger sets it.

### 4. Navigation
- An athlete (no `trainers` row) lands on `/training` instead of the
  placeholder home.
- A trainer with an active self-link (role hint `hasActiveLink`) gets a
  "Mi entrenamiento" button on his home page (D1 "my training" switch).
- Routes under `RequireAuth`, with a guard that needs `hasActiveLink` from
  the cached role hint (offline-safe). The role hint and `RequireAuth`'s
  handling of unlinked users don't change.
- **Not in this step:** a read-only view for former athletes. It affects
  nobody today.

## Database (one new migration, `…_set_log_halves_and_notes.sql`)

- `set_logs.reps`: `smallint` → `numeric(4, 1)`, with check
  `set_logs_reps_half_check`: `reps is null or (reps >= 0 and reps * 2 =
  trunc(reps * 2))`. It replaces the old reps check (drop and re-add it by
  name).
- `set_logs`: **add** `note text`, null, or 1–200 characters after
  trimming (named check), with a comment.
- Any view or function that uses `set_logs.reps` is checked. None is
  expected; the views don't use it.
- pgTAP: extend `06_athlete_logs` or add `11_set_log_halves.test.sql`:
  - 11.5 accepted, 11.3 refused, negative refused;
  - a note over 200 characters refused;
  - the athlete can upsert on the natural key (insert, then update the same
    row);
  - a trainer correction still works.
- Hosted: `set_logs` is empty (checked before the push).
- `docs/schema-v1.md` updated for `set_logs`; `database.types.ts`
  regenerated.

## New dependencies (decided in the stack; installed now)

`dexie`, `@tanstack/react-query-persist-client`,
`@tanstack/query-async-storage-persister` (or the persister API that the
installed TanStack Query v5 version ships). No UUID library.

## Non-goals

- Meal ticks, daily metrics (step 9); check-in, measurements (step 10);
  trainer review (step 11).
- Progress arrows, records, tonnage, volume per muscle.
- Background Sync API (not on iOS). Sync runs only while the app is open.
- Logging the warm-up.
- Editing which exercises a day has. The athlete can only add or remove
  extra sets.
- Timers, plate calculators.

## Anti-goals

- **Losing a typed set:** closing the app, losing signal or reloading must
  never drop it.
- **Duplicates:** two devices, a retry or a reinstall update the same rows
  (natural keys, UUID v5 sessions).
- **Retrying forever** a write that RLS refused.
- A route that waits on the network, or a network error that signs out.
- Another user's data visible on a shared phone after logout.

## Testing

- Unit (Vitest):
  - the program-week math;
  - day status;
  - the effective prescription per week (reuse `effectiveVersion`);
  - the last-week lookup;
  - outbox merge/coalesce rules;
  - overlay application;
  - error classification (retry vs failed);
  - UUID v5 (RFC vector + a fixed pair);
  - the reps/weight/note parsing with a Spanish decimal comma.

  The outbox logic is written against a small storage interface, so it is
  tested with an in-memory fake (Dexie itself isn't run in the node test
  environment).
- pgTAP as listed above.
- Manual, on a build (`npm run build && npm run preview`), against the
  local stack:
  - log sets offline (devtools offline), reload, come back online, and
    check that the rows land once;
  - two browser profiles logging the same session.

## Left to the builder

Component split, query keys under `['athlete', …]`, the exact debounce, the
look of the set rows on a 360 px screen, and whether the outbox code lives
in `src/lib/offline/` or a feature folder.
