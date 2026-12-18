# Step 8 — Athlete training and offline core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The athlete sees this week's training days with their status, opens a day, and logs reps, weight and a note per set; every change is stored on the phone first (Dexie outbox) and sent as an upsert on its natural key when there is signal, with the athlete's queries persisted to IndexedDB.

**Architecture:** One migration (half reps, set note). A generic offline core in `src/lib/offline/`: pure outbox rules and a flush loop written against a small storage interface (tested with an in-memory fake), a Dexie implementation of that interface, the supabase sender, the persisted TanStack Query cache, and the wiring (triggers, auth clearing rules). The training feature (`src/features/training/`) holds the pure week/status/last-week/parsing logic, its queries and change builders, and the two screens. Sync UI (indicator, error groups, logout confirmation) lives in `src/features/sync/`.

**Tech Stack:** Postgres/pgTAP (Supabase CLI v3), React 19, React Router data mode, TanStack Query 5.107 + `@tanstack/react-query-persist-client` + `@tanstack/query-async-storage-persister` (both pinned to 5.107.1, the installed query-core), Dexie 4, Web Crypto (SHA-1 for UUID v5), i18next, shadcn/ui.

**Spec:** `docs/superpowers/specs/2026-12-17-athlete-training-design.md` (and `docs/schema-v1.md` D5, D6, D7, D12, §4, §5; `CLAUDE.md`).

## Global Constraints

- Every rule in `CLAUDE.md` (Offline, Auth & session, PWA, Security, Database, i18n, scope).
- New dependencies only: `dexie`, `@tanstack/react-query-persist-client`, `@tanstack/query-async-storage-persister`. No UUID library.
- No Workbox `runtimeCaching`; the service worker stays app-shell only.
- Route decisions use local state only (stored user + cached role hint); network errors never sign out; logout stays `signOut({ scope: 'local' })` through `authStore.logout()`.
- Athlete writes only through the outbox, as upserts on the natural key (D12) with the key fields, the insert-required fields and the changed fields; deletes by natural key. `updated_at` is never sent.
- Session id = UUID v5 of `` `${training_day_id}/${program_week}` `` in the repo's fixed namespace `TRAINING_SESSION_NAMESPACE`; set log ids = `crypto.randomUUID()`.
- Persisted cache: only query keys starting with `'athlete'`, `maxAge` 30 days, `buster` = `` `v1:${userId}` ``; athlete queries use `networkMode: 'offlineFirst'` and `gcTime: Infinity` (a 30-day timer overflows setTimeout and fires at once).
- Errors: network/thrown, 5xx and 401 → retried at the next trigger; 42501, 23xxx, other 4xx, and a write that touched no row → `failed`, never retried automatically.
- Every user-facing string in both `src/locales/es/common.json` and `src/locales/en/common.json` (namespaces `training.*`, `sync.*`, plus `home.myTraining`).
- DB commands only under `flock /tmp/claude-1000/fitnessapp-db.lock` (shared local stack).
- Commits: English, conventional prefix, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Done: `npm run lint`, `format:check`, `typecheck`, `test`, `build`; under the lock `db:reset && db:test`, `db:types` with no diff.

## Review Focus

1. A delete of a set whose upsert never reached the server (added and removed offline) → the delete touches no row; it must count as success, not "failed" (Task 3: zero-row delete re-reads the key; not visible → success).
2. An athlete removes an extra set, then types into that set number again before the delete was sent → the server must not keep the old reps/weight/note (Task 2 test: upsert after a pending delete nulls the mutable fields).
3. Editing a past session's note days later must not move `performed_on` to today (Task 5 test: `sessionChange` reuses the known `performed_on`).
4. A Spanish user types "57,5" kg or "11,5" reps; "11,3" reps and "1.234" are refused without sending anything (Task 4 parsing tests).
5. A successful send followed by a refetch must never flash the pre-write value (Task 3: `onSent` receives the returned row before the entry is removed; Task 6 patches it into the cache).

---

### Task 1: Migration — half reps and set notes

**Files:**
- Create: `supabase/migrations/20261218090000_set_log_halves_and_notes.sql` (created with `npx supabase migration new set_log_halves_and_notes </dev/null`, then renamed so it sorts after step 7's `20261217202734_meal_builder.sql`)
- Create: `supabase/tests/database/11_set_log_halves.test.sql`
- Modify: `supabase/tests/database/06_athlete_logs.test.sql` (the negative-reps test names the new constraint)
- Regenerate: `src/lib/database.types.ts`
- Modify: `docs/schema-v1.md` (`set_logs` entry, §7 one line), `CLAUDE.md` (test list)

**Produces:** `set_logs.reps numeric(4,1)` (TS `number | null`), `set_logs.note text | null`; constraints `set_logs_reps_half_check`, `set_logs_note_check`.

- [ ] **Step 1: Write `11_set_log_halves.test.sql`** (`plan(n)`, fixtures inserted as postgres like `06`, ids `…11xx`): `col_type_is('set_logs','reps','numeric(4,1)')`; `has_column('set_logs','note')`; as a1: insert reps 11.5 lives; update to 11.3 throws `23514` naming `set_logs_reps_half_check`; -1 throws the same; note of 201 chars throws `set_logs_note_check`; note `'   '` throws; note `' + banda '` lives; upsert `on conflict (training_session_id, day_exercise_id, set_number) do update` twice → `count(*) = 1` and the second reps value kept; as t1 `update … set reps = 9.5` returns 1 row; `col_type_is` comment exists (`obj_description`) for `note`.
- [ ] **Step 2: Run under the lock** `npm run db:reset && npm run db:test` → 11 fails (column type, note missing).
- [ ] **Step 3: Write the migration:** `alter column reps type numeric(4,1)`; drop `set_logs_reps_check`; add `set_logs_reps_half_check check (reps is null or (reps >= 0 and reps * 2 = trunc(reps * 2)))`; add `note text` with `set_logs_note_check check (note is null or char_length(btrim(note)) between 1 and 200)`; `comment on column` for `reps` (updated) and `note`. Grep the views and functions for `set_logs.reps` first (none expected).
- [ ] **Step 4: Update `06`'s negative-reps expectation to `set_logs_reps_half_check`; run under the lock** → all pass. `npm run db:types`; docs lines; commit `feat(db): allow half reps and a note per logged set`.

### Task 2: Outbox rules and flush loop (pure, storage interface)

**Files:**
- Create: `src/lib/offline/outbox-rules.ts` + `outbox-rules.test.ts`
- Create: `src/lib/offline/write-errors.ts` + `write-errors.test.ts`
- Create: `src/lib/offline/outbox.ts` + `outbox.test.ts` (in-memory fake storage in the test)
- Create: `src/lib/offline/uuid-v5.ts` + `uuid-v5.test.ts`

**Produces:**
- `type OutboxTable = 'training_sessions' | 'set_logs'`; `OUTBOX_TABLES: Record<OutboxTable, { key: string[]; mutable: string[]; parent: boolean }>` (sessions: key `training_day_id, program_week`, mutable `completed_at, notes`, parent; set_logs: key `training_session_id, day_exercise_id, set_number`, mutable `reps, weight_kg, note`).
- `type OutboxChange = { userId; table; key: Record<string, string | number>; op: 'upsert' | 'delete'; patch: Record<string, unknown>; group: string; context: { trainingDayId: string; programWeek: number } }`
- `type OutboxEntry = OutboxChange & { seq: number; id: string; rowKey: string; createdAt: number; attempts: number; lastError: WriteErrorReason | null; status: 'pending' | 'failed'; revision: number }`
- `rowKey(table, key): string`; `mergeChange(existing: OutboxEntry | undefined, change): Omit<OutboxEntry, 'seq'> | OutboxEntry`; `isHeld(entry, entries): boolean`; `errorGroups(entries): ErrorGroup[]` with `ErrorGroup = { id: string; context; entries: OutboxEntry[]; reason }`; `applyOverlay<T>(rows: T[], entries, table): T[]`.
- `type WriteErrorReason = 'network' | 'server' | 'auth' | 'rls' | 'constraint' | 'rejected' | 'no_row'`; `classifyWriteError(error: { status?: number; code?: string } | unknown): { retry: boolean; reason: WriteErrorReason }`.
- `interface OutboxStorage { list(userId): Promise<OutboxEntry[]>; find(userId, rowKey); get(seq); add(entry without seq): Promise<number>; put(entry); remove(seqs: number[]); removeUser(userId); atomically<T>(fn: () => Promise<T>): Promise<T> }`.
- `createOutbox(deps: { storage; send(entry): Promise<SendResult>; isOnline(): boolean; currentUserId(): string | null; now(): number; newId(): string })` → `{ enqueue(change): Promise<void>; flush(): Promise<void>; retryGroup(group): Promise<void>; discardGroup(group): Promise<void>; clearUser(userId): Promise<void>; countFor(userId): Promise<number>; reload(): Promise<void>; getSnapshot(): OutboxEntry[]; subscribe(listener): () => void; onSent(listener: (entry, row: Record<string, unknown> | null) => void): () => void; onFlushed(listener: (sentAny: boolean) => void) }`; `SendResult = { ok: true; row: Record<string, unknown> | null } | { ok: false; error: unknown }`.
- `uuidV5(name: string, namespace: string): Promise<string>`.

- [ ] **Step 1: Tests.** `uuidV5('www.example.com', '6ba7b810-9dad-11d1-80b4-00c04fd430c8')` → `'2ed6657d-e927-568b-95e1-2665a8aea6a2'` (RFC 9562 A.4); one fixed `(day id, week)` pair → the value Python's `uuid.uuid5` gives. Merge: none+upsert → new; upsert+upsert → patch merged, revision+1, seq kept; upsert+delete → delete with empty patch; delete+upsert → upsert with `reps/weight_kg/note: null` then the new patch; delete+delete → unchanged; a failed entry stays failed when merged. `isHeld`: a set entry whose group has a failed session entry → true; a pending session → false. `errorGroups`: failed session + 2 sets of its group → one group of 3; a lone failed set → its own group. `applyOverlay`: upsert onto an existing row merges fields; onto a missing row appends `{...key, ...patch}`; delete removes. Classification: thrown `TypeError`, status 0, 503, 401 → retry; `42501`, `23505`, 400 with `PGRST204`, 404 → failed with reasons `rls`, `constraint`, `rejected`. Flush (fake storage, fake send): order by seq; success removes and calls `onSent` with the row; a merge during the in-flight send keeps the entry; retry error stops the loop and keeps `attempts` incremented; failed error marks `failed` and continues; held set skipped; offline or no user → no send; other user's entries never sent; `retryGroup` resets to pending and sends; `discardGroup` removes; `clearUser` removes only that user's.
- [ ] **Step 2: Run** `npx vitest run src/lib/offline` → fails (modules missing).
- [ ] **Step 3: Implement.** Enqueue runs inside `storage.atomically` and a per-instance promise chain. Flush: one run at a time (a call during a run schedules one more run); for each pending, non-held entry in seq order: `attempts+1` and save, `send`, then on ok remove only if `revision` unchanged (else keep pending), call `onSent`; on retry → save `lastError`, stop; on failed → `status: 'failed'`. After the run, `onFlushed(sentAny)`.
- [ ] **Step 4: Run** → pass. Commit `feat(offline): add the outbox rules, flush loop and UUID v5`.

### Task 3: Dexie storage, sender, persisted cache and wiring

**Files:**
- Create: `src/lib/offline/db.ts` (Dexie `fitnessapp`: `outbox: '++seq, userId, [userId+rowKey]'`, `queryCache: 'key'`; `dexieOutboxStorage: OutboxStorage`; `idbKeyValue` for the persister)
- Create: `src/lib/offline/send.ts` (supabase sender)
- Create: `src/lib/offline/query-persistence.ts` + `query-persistence.test.ts` (`shouldPersistQuery`, `persistOptionsFor(userId)`, `PERSIST_MAX_AGE_MS`)
- Create: `src/lib/offline/sync.ts` (singletons, triggers, sign-out rules), `src/lib/offline/use-outbox.ts` (hooks), `src/lib/query-client.ts`
- Modify: `src/app/providers.tsx`, `package.json`, `package-lock.json`

**Produces:** `outbox` (the app instance), `startSync(): () => void`, `clearOfflineDataForLogout(userId): Promise<void>`, `useOutboxEntries(userId): OutboxEntry[]`, `PersistedQueries` component, `queryClient`.

- [ ] **Step 1: Test** `shouldPersistQuery`: `['athlete', 'u', 'blocks']` success → true; `['builder', …]` → false; athlete query in `error` → false. `persistOptionsFor('u1').buster === 'v1:u1'`, `maxAge === 30 days`.
- [ ] **Step 2: Implement.** `send`: upsert → `from(table).upsert({...key, ...patch}, { onConflict: key.join(',') }).select()`, one row expected (zero → `no_row`); delete → `delete().match(key).select('id')`; zero rows → `select('id').match(key)`: visible → `no_row` failure, gone → ok. Sync: subscribe to `authStore`; flush on start, `focus`, `online`, after each enqueue; when the store goes from a user to signed out → `persister.removeClient()` + `queryClient.clear()` (outbox kept). `PersistedQueries` restores then subscribes per user id (`persistQueryClientRestore` / `persistQueryClientSubscribe`), wrapping children in `IsRestoringProvider`.
- [ ] **Step 3:** Install deps (pinned TanStack 5.107.1, `dexie@^4.4.7`); wire providers (replace "No cache persistence yet (step 12)"). Run app checks; commit `feat(offline): persist athlete queries and store writes in a Dexie outbox`.

### Task 4: Training pure logic

**Files:** `src/features/training/weeks.ts`, `day-status.ts`, `last-week.ts`, `set-input.ts`, each with a `.test.ts`.

**Produces:**
- `localDateString(d: Date): string`; `mondayOf(d: Date): string`; `addDays(date: string, n: number): string`; `programWeekOf(startsOn: string, monday: string): number` (`floor(days/7)+1`, may be ≤ 0); `blockInEffect<T extends { starts_on: string | null; status: string }>(blocks: T[], monday: string): T | null`; `weekTiming(monday: string, todayMonday: string): 'past' | 'current' | 'future'`.
- `dayStatus(session: { completed_at: string | null; setCount: number } | null, timing): 'done' | 'incomplete' | 'pending' | 'skipped'`.
- `lastWeekLog(logs: { program_week; set_number; reps; weight_kg }[], week, setNumber): { week; reps; weight_kg } | null` and `formatLastWeek(log, week, formatNumber): string` (`"8 × 60"`, `"S3: 8 × 60"`).
- `parseRepsInput(text)`, `parseWeightInput(text)`, `parseNoteInput(text)` → `{ ok: true; value: number | string | null } | { ok: false }`; `formatDecimal(n: number | null, locale): string`.

- [ ] **Step 1: Tests.** `programWeekOf('2026-12-07','2026-12-14') === 2`, `('2026-12-14','2026-12-07') === 0`; `mondayOf` for a Sunday 2026-12-20 → `'2026-12-14'`; `blockInEffect`: active from 12-21 and archived from 11-02, Monday 12-14 → the archived one; Monday 12-21 → the new one; draft ignored; before both → null. `dayStatus`: completed → done; setCount>0 → incomplete; null + current/future → pending; null + past → skipped; session with 0 sets, no completion, past → skipped. `lastWeekLog`: W−1 present → it; gap → older week; a row with both values null ignored; later weeks ignored. Parsing: `"11,5"` → 11.5, `"11.5"` → 11.5, `"11,3"` → error, `"-1"` → error, `""` → null, `"57,5"` kg → 57.5, `"57,555"` → error, `"1.234"` → error, note of 201 chars → error, `"  "` → null.
- [ ] **Step 2–4:** run → fail; implement; run → pass. Commit `feat(training): add week, status, last-week and input logic`.

### Task 5: Training data, change builders and cache sync

**Files:** `src/features/training/training-api.ts` (queries), `training-writes.ts` + `training-writes.test.ts`, `use-training.ts` (hooks with overlay).

**Produces:**
- `athleteKeys.plan(userId)`, `athleteKeys.logs(userId, mesocycleId)`; `planQuery(userId)` (`{ summaries, blocks }`: every non-draft dated mesocycle's id, name, starts_on and status, and the trees of `neededBlockIds` (in effect this week, next, previous) incl. warm-up and `exercise(name, technique_notes, video_url)`), `logsQuery(userId, block)` (`{ dayIds; sessions; setLogs }`, paged by 1000).
- `TRAINING_SESSION_NAMESPACE`; `sessionIdFor(dayId, week): Promise<string>`; `sessionChange(args: { userId; dayId; week; sessionId; performedOn: string; fields: { completed_at?; notes? } })`; `setChange(args: { userId; dayId; week; sessionId; dayExerciseId; setNumber; setId: string; fields })`; `setDelete(…)`. All return `OutboxChange`.
- `registerTrainingCacheSync(outbox, queryClient)`.

- [ ] **Step 1: Tests**: `sessionChange` patch carries `id`, `athlete_id`, `performed_on` (the given one) and only the given fields — never `updated_at`; `setChange` key is the natural key, patch has `id`, `athlete_id`, `training_day_id` plus changed fields only; group = session id; `sessionIdFor` deterministic.
- [ ] **Step 2–4:** fail; implement; pass. Commit `feat(training): add the athlete queries and outbox changes`.

### Task 6: Screens, navigation, logout confirmation

**Files:** `src/features/training/week-page.tsx`, `session-page.tsx`, `set-row.tsx`, `use-debounced-save.ts`; `src/features/sync/sync-indicator.tsx`, `sync-errors.tsx`, `logout-button.tsx`; modify `src/app/router.ts`, `src/app/routes/home.tsx`, `src/features/auth/{auth-context.ts,auth-provider.tsx,route-guards.tsx}` (`hasActiveLink` + `RequireActiveLink`), both `common.json`, `CLAUDE.md` structure lines.

- [ ] Routes `training` and `training/:trainingDayId/week/:week` under `RequireAuth` → `RequireActiveLink`; home redirects role `athlete` to `/training`; trainer with `hasActiveLink` gets "Mi entrenamiento".
- [ ] Week page: `?on=<monday>` search param, arrows, block in effect, days with status, empty states, sync indicator, error groups (Reintentar / Descartar), logout button.
- [ ] Session page: warm-up `<details>`, exercises with prescription for W, set rows (target, last week, reps/kg inputs `inputMode="decimal"`, note), add/remove extra set, session note, finish/reopen; future weeks read-only; saves debounced 500 ms, flushed on blur and `visibilitychange`.
- [ ] Logout button: count this user's entries; if > 0 an alert dialog with N; confirm → `clearOfflineDataForLogout(userId)` then `logout()`.
- [ ] App checks; commit `feat(training): add the athlete week view and session logging`.

### Task 7: Verification

- [ ] Under the lock: `db:reset && db:test`, `db:types` (no diff). App checks.
- [ ] Scratch script (outside the repo) as t1 then a1 on the local stack: copy/save/activate a block for a1, then the exact outbox upserts (session v5 id; set reps 11.5 + note twice → one row; delete by key). `db:reset` afterwards under the lock.
- [ ] If a headless browser exists, drive `npm run build && npm run preview`.
