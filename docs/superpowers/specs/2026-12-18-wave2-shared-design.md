# Wave 2 — shared decisions (steps 9, 10, 11)

Decided with Noé on 2026-12-18. Steps 9, 10 and 11 are built in parallel,
each on its own branch, from a common base branch (`wave2-base`) that holds
these designs and the athlete navigation shell below. Data model:
`docs/schema-v1.md`. Offline core: step 8 (`src/lib/offline/`,
`src/features/sync/`), reused as is.

## Decisions (Noé, 2026-12-18)

1. **Day type on the meals screen: auto + switch.** A date is a training day
   when the athlete has a training session with `performed_on` on that date,
   otherwise a rest day. A switch at the top lets him flip it. Nothing is
   stored in the database (details in the step 9 design).
2. **Check-ins get a "reviewed" mark.** The trainer taps "Revisado"; his
   athletes list shows who has a new or updated check-in. One small database
   change (step 11).

## Calls made by Claude (Noé: "do whatever you think is best")

- **Athlete navigation:** a bottom bar on every athlete screen with four
  tabs: **Entreno** (`/training`), **Comidas** (`/meals`), **Diario**
  (`/daily`) and **Check-in** (`/checkin`). Body measurements live under the
  Check-in tab (`/checkin/measurements`), reached from a two-way switch at
  the top of that tab ("Check-in · Medidas").
  - A trainer who is his own athlete sees a fifth item, **Entrenador**,
    back to his home page.
  - The bar is fixed at the bottom, safe-area aware, 4–5 equal items with an
    icon (lucide, already installed through shadcn) and a label, the active
    one highlighted. It must not cover content (bottom padding on the page).
  - The session page (`/training/:trainingDayId/week/:week`) keeps the bar.
- **The shell is built once, on `wave2-base`, before the steps start:** the
  bar, the `RequireActiveLink` layout that shows it, and placeholder pages
  for `/meals`, `/daily`, `/checkin` and `/checkin/measurements`. Steps 9 and
  10 replace their own placeholder files, so the three branches touch
  different files except the locale files and `CLAUDE.md`.
- **Athletes land on `/training`** as today.
- **Every athlete write goes through the step 8 outbox** (natural-key
  upserts, changed fields only, held and failed entries, overlay), as
  generalised by the base work below. Rows of the new tables get their id
  from the server default; the client identifies them by natural key.
- **Every athlete query is under `['athlete', userId, …]`**, so it is
  persisted for offline use, `offlineFirst`, never garbage-collected, and
  cleared on logout (step 8 rules).
- **Dates are the device's local date** (`localDateString`, `mondayOf` in
  `src/features/training/weeks.ts`). Weeks start on Monday.
- **Derived values are computed in the client** from the cached rows with
  the pending outbox entries applied, so they are right offline: weekly
  averages (the same math as the `daily_metrics_weekly` view), meal macros
  (`src/features/nutrition/macros.ts`), body fat (the same formula as the
  `body_fat_estimates` view). Each pure function has a test, including one
  that pins it to the view's numbers on a fixed example. Trainer screens
  (online) may read the views directly.

## Base work on `wave2-base`, before the three steps start

Found by the builder checks: step 8's offline core is wired for training
only, so steps 9 and 10 would each have to generalise it and their branches
would clash. It is generalised once, here, by one builder, before the three
steps branch from `wave2-base`:

1. **The athlete shell** described above: bottom bar, layout, placeholder
   pages for `/meals`, `/daily`, `/checkin`, `/checkin/measurements`.
2. **Sync status in the shell:** the sync indicator and the error groups
   (Reintentar / Descartar) move from the week page into the shell, so a
   failed write shows on every athlete tab.
3. **Generic outbox context:** `OutboxContext` becomes a tagged union with
   one kind per screen, and the error label is rendered per kind:
   - `session` (training day, program week): "Torso, semana 3", as today;
   - `meals` (date): "Comidas, 12 dic";
   - `daily` (date): "Diario, 12 dic";
   - `checkin` (week Monday): "Check-in, semana del 8 dic";
   - `measurements` (date): "Medidas, 12 dic".
   `group` stays the parent row id for set logs, and is the entry's own
   natural key for the new tables (no parent, nothing held).
4. **The four new tables in `OUTBOX_TABLES`**, with their natural keys
   (D12) and mutable fields: `meal_logs` (`meal_option_id`),
   `daily_metrics` (`fasted_weight_kg`, `steps`, `sleep_minutes`,
   `stress`), `weekly_checkins` (every answer column),
   `body_measurements` (every site). None is a parent.
5. **An upsert never changes an existing row's id.** Today `send.ts` sends
   the patch's `id`, so a second device's upsert rewrites the primary key of
   the row it lands on. From now on `id` is sent only for
   `training_sessions` (its UUID v5 is the same on every device). Every
   other table leaves `id` out and lets the server default create it; the
   client identifies those rows by natural key. Set logs are changed the
   same way, with a test.
6. **Cache updates per feature:** a small registry where each feature
   registers how a sent entry updates its cached queries. Training's
   current `registerTrainingCacheSync` / `applySentEntry` move into it
   unchanged in behaviour.
7. **Device drafts:** a Dexie table `drafts` (`userId`, `kind`, `key`,
   `data`, `updatedAt`) for data kept on the device before it is sent (the
   step 10 check-in draft). The logout confirmation counts unsent outbox
   entries **and** drafts of that user; confirming clears both. Any other
   sign-out keeps both, tagged by user (step 8 rule).
8. Tests for each of the above; every existing test still passes; the step
   8 browser checks still pass (log sets offline, reload, online, rows land
   once).

## Merge order and conflicts

- Steps 9, 10 and 11 merge in the order they are ready. Each merges `main`
  before its PR; the locale files are merged as a key union (no clashes
  expected: each step uses its own top-level i18n namespace: `meals`,
  `daily`, `checkin`, `measurements`, `review`).
- Only step 11 has a migration. Steps 9 and 10 need none.
- `docs/schema-v1.md` and `CLAUDE.md` get one short entry per step.

## Out of scope for the whole wave

Progress charts and dashboards, supplements tracking, photo uploads, a reply
or chat on check-ins, push notifications or reminders, recording which swaps
were applied (schema-v1 §8).
