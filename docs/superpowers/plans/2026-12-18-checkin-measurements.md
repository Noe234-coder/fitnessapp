# Check-in and measurements (step 10) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The athlete answers his weekly check-in and logs his body measurements on his phone, offline-first, through the outbox.

**Architecture:** Pure logic files (weeks, answers/draft, measurements, body fat, outbox changes) each with a Vitest test; one API file with three cached `['athlete', userId, …]` queries; a cache-updates object registered in providers (already wired); two screens that read cached rows with the pending outbox entries applied (`applyOverlay`). The check-in draft lives in the Dexie `drafts` table (kind `checkin`, key = week Monday).

**Tech Stack:** React + TypeScript, TanStack Query, Dexie (drafts, outbox), i18next, Tailwind/shadcn.

**Spec:** `docs/superpowers/specs/2026-12-18-checkin-measurements-design.md` (shared rules: `2026-12-18-wave2-shared-design.md`).

## Global Constraints

- No migration, no new dependency. Shared files (`src/lib/offline/*`, `src/features/sync/*`, `providers.tsx`, `router.ts`) untouched unless unavoidable.
- All strings in i18n, `es` + `en`, namespaces `checkin` and `measurements` only (plus existing keys).
- Answer codes exactly as schema-v1 §4; satiety smallint 1–5.
- Upsert keys: `weekly_checkins (athlete_id, week_starts_on)`, `body_measurements (athlete_id, measured_on)`; no `id` sent; changed fields only.
- Text answers: trimmed, empty → null, max 2000 characters.
- Measurements: cm, 1 decimal, Spanish comma accepted, > 0, `numeric(5,1)` (≤ 9999.9).
- Body fat: Navy inch formula (D11), rounded to 2 decimals like the view; null when an input is missing or a log argument ≤ 0.
- Week of the check-in: Fri–Sun → this week's Monday; Mon–Thu → last week's Monday; never a week after the current one.

## Review Focus

- A draft started before another device's row arrived: sending it must not erase that row's answers with nulls (only answered fields of a new draft are sent). Test in Task 2.
- Diet adherence switched back to 100% after typing a missed reason: the hidden reason is not sent (new) / cleared (edit). Test in Task 2.
- "1.000" typed in Spanish for a measurement: refused, not saved as 1. Test in Task 3.
- Week crossing a month/year boundary in the title ("29 dic – 4 ene"): uses `Intl.DateTimeFormat#formatRange`. Test in Task 1.
- A `?week=` / `?on=` param that is not a date, not a Monday, or in the future: falls back to the default. Test in Task 1 and Task 3.

---

### Task 1: Check-in weeks

**Files:** Create `src/features/checkin/checkin-weeks.ts`, test `checkin-weeks.test.ts`.

**Interfaces:** Produces
- `defaultCheckinWeek(now: Date): string` — Fri/Sat/Sun → `mondayOf(now)`; Mon–Thu → `addDays(mondayOf(now), -7)`.
- `parseWeekParam(raw: string | null, now: Date): string` — a valid date's Monday if ≤ `mondayOf(now)`, else `defaultCheckinWeek(now)`.
- `canGoToNextWeek(week: string, now: Date): boolean` — `addDays(week, 7) <= mondayOf(now)`.
- `formatWeekRange(week: string, language: string): string` — `formatRange` of Monday…Sunday, `{day:'numeric', month:'short'}`.

- [ ] Tests: Thursday 2026-12-17 → `2026-12-07`; Friday 2026-12-18 → `2026-12-14`; Sunday 2026-12-20 → `2026-12-14`; Monday 2026-12-21 → `2026-12-14`; param `2026-12-10` → `2026-12-07`; param `garbage`, `2026-13-01`, a future Monday → default; `formatWeekRange('2026-12-07','es') === '7–13 dic'`; across years contains `dic` and `ene`.
- [ ] Run, fail; implement on top of `weeks.ts`; run, pass; commit.

### Task 2: Answers, draft and patches

**Files:** Create `src/features/checkin/checkin-answers.ts` (+ test).

**Interfaces:** Produces
- `CHECKIN_QUESTIONS` grouped `training | nutrition | rest | message`, each `{ field, kind: 'choice' | 'satiety' | 'text', codes? }`.
- `type CheckinAnswers` (13 nullable fields), `EMPTY_ANSWERS`, `answersOf(row)`.
- `type CheckinDraft = { startedFrom: 'new' | 'sent'; answers: Partial<CheckinAnswers> }`.
- `normalizeText(text: string | null): string | null` (trim, '' → null, slice 2000).
- `showMissedReason(dietAdherence: string | null): boolean` — set and not `'100'`.
- `displayAnswers(row: CheckinAnswers | null, draft: CheckinDraft | null): CheckinAnswers`.
- `draftPatch(draft: CheckinDraft, row: CheckinAnswers | null): Partial<CheckinAnswers>` — texts normalized; hidden missed reason → null; `new`: non-null values only; `sent`: values differing from the row.
- `withAnswer(draft | null, row | null, field, value): CheckinDraft`.
- `checkinSummary(answers, t): string` — one line for the history.

- [ ] Tests: normalize (`'  hola '`, `'   '`, 2001 chars); missed-reason rule (null, '100', 'gt_80'); new draft sends only answered fields (an unanswered/cleared field never appears, even with a row present); sent draft sends only changed fields, nulls included; hidden reason; display merges row and draft.
- [ ] Implement; pass; commit.

### Task 3: Measurements and body fat

**Files:** Create `src/features/checkin/measurements.ts`, `body-fat.ts` (+ tests).

**Interfaces:** Produces
- `MEASUREMENT_SITES` (12 columns, form order), `type Site`, `type MeasurementValues = Record<Site, number | null>`.
- `parseCm(text: string, language: string): { ok: true; value: number | null } | { ok: false }` — `parseDecimal`, `isThousandsGrouping`, > 0, ≤ 9999.9, `roundTo(…,1)`.
- `formatCm(value: number | null, language: string): string`.
- `measurementPatch(row: MeasurementValues | null, edits: Partial<Record<Site,string>>, language)` → `{ ok: true; patch } | { ok: false; invalid: Site[] } | { ok: false; empty: true }` — empty = no site would have a value after save.
- `withChanges(rows)` — newest first, each site `{ value, change }` vs the previous dated row having that site.
- `parseDateParam(raw, today): string`.
- `bodyFatPct(profile: { sex; height_cm } | null, m: { navel_cm; neck_cm; hip_cm }): number | null`; `profileGap(profile): 'none' | 'sex' | 'height' | 'both'`.

- [ ] Tests: `'85,5'` → 85.5, `'1.000'` in `es` refused, `'0'` refused, `''` → null; patch changed fields only; all-empty refused; change vs previous; body fat men/women pinned to values computed by Postgres on the view's formula (7_views numbers: men 85/38/180, women 75/95/32/165); nulls for missing inputs and non-positive log args.
- [ ] Implement; pass; commit.

### Task 4: Outbox changes, queries, cache updates

**Files:** Create `checkin-writes.ts` (+ test), `checkin-api.ts`, `use-checkin.ts`; replace `checkin-cache-updates.ts`.

**Interfaces:**
- `checkinChange(userId, week, patch): OutboxChange` — `standaloneChange`, table `weekly_checkins`, key `{athlete_id, week_starts_on}`, context `{kind:'checkin', weekStartsOn}`.
- `measurementChange(userId, date, patch)` / `measurementDelete(userId, date)` — context `{kind:'measurements', date}`.
- `checkinKeys.checkins|measurements|profile(userId)` = `['athlete', userId, 'checkins' | 'measurements' | 'profile']`.
- `checkinCacheUpdates.onSent` → `applySentRow` on the matching list (cancel first); `onFlushed` → invalidate both lists.
- Hooks `useCheckins()`, `useMeasurements()`, `useAthleteProfile()` return the query + rows with `applyOverlay`.

- [ ] Tests on the change builders (keys, group = rowKey, context, delete patch empty); implement; commit.

### Task 5: Check-in screen

**Files:** Replace `checkin-page.tsx`; create `choice-chips.tsx`, `use-checkin-draft.ts`, `checkin-history.tsx`; i18n keys `checkin.*`.

- Week from `?week=` (Task 1), arrows, title "Semana del …".
- Draft loaded from `drafts` (kind `checkin`, key week); every tap/typing saves it; a draft whose patch is empty is deleted.
- Status: no row → draft note / "Enviar" (disabled with no answer); row → "Enviado" or "Pendiente de enviar" (outbox entry for that row key) and "Guardar cambios" (enabled with a non-empty patch) + "Descartar cambios".
- Send: `outbox.enqueue(checkinChange(…draftPatch…))`, then `drafts.deleteDraft`.
- History: overlay rows, newest first, tap → `?week=`.
- [ ] Build, lint, commit.

### Task 6: Measurements screen

**Files:** Replace `measurements-page.tsx`; create `measurements-history.tsx`; i18n `measurements.*`.

- `?on=` date (default today, max today) with a date input; 12 fields with hints; edits = touched fields only; Guardar → `measurementPatch` → enqueue; refused empty / invalid shown; Borrar with AlertDialog → `measurementDelete`.
- History table (horizontal scroll, date column sticky): value + change per site, body fat, profile-gap line.
- [ ] Build, lint, commit.

### Task 7: pgTAP upserts, docs, checks

- [ ] `supabase/tests/database/12_checkin_upserts.test.sql`: A1 upserts a check-in and a measurement twice on the natural key → one row each, the untouched field kept.
- [ ] CLAUDE.md structure entry for `src/features/checkin/`.
- [ ] All checks; browser script; push.
