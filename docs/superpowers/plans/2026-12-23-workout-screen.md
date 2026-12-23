# Workout Screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Rebuild the athlete's workout screen around one open exercise, then give the app its yellow accent and a dark mode.

**Architecture:** Pure rules (progress, improvements, timer) in tested files; `session-page.tsx` keeps loading and writes and delegates drawing to small components. Closed exercises stay mounted but hidden, so unsaved or invalid text survives. Writes keep going through `createSessionWrites`.

**Tech Stack:** React 19, Tailwind 4, i18next, Vitest (node).

**Spec:** `docs/superpowers/specs/2026-12-23-workout-screen-design.md`

## Global Constraints
- No new dependency, migration or network call. Every string in `es` and `en`.
- Tap targets at least 44 px. Colours through theme tokens only.
- Two PRs: tasks 1–4, then task 5.

## Review Focus
- Copy tapped right after typing a number: the typed number wins (task 3, browser check).
- Invalid text in an exercise that is then closed: still there, with its error, when reopened (task 3, browser check).
- Phone clock moved, or corrupt stored timer: the timer is idle, never hours long (task 2 test).
- A block with exercises that have no sets this week: they are never "next" and don't divide by zero (task 1 test).
- A bodyweight set (no kg): copy and "improved" work on reps alone (task 1 test).

### Task 1: Progress and improvements
**Files:** Create `src/features/training/session-progress.ts`, `improvements.ts`, each with a `.test.ts`
**Produces:** `exerciseProgress(prescribed: number, logged: SetValue[]): { done; total }`, `isComplete(p)`, `firstIncomplete(list): number | null`, `nextIncomplete(list, from): number | null`, `setImprovement(set, last, minReps): Improvement | null`, `bestImprovement(list): Improvement | null` with `Improvement = { kind: 'kg' | 'reps'; amount; before; now }`
- [x] Failing tests, then the code, then commit.

### Task 2: Rest timer and screen lock
**Files:** Create `rest-timer.ts` (+ test), `rest-timer-bar.tsx`, `use-wake-lock.ts`
**Produces:** `stepDuration(s, delta)`, `formatClock(s)`, `secondsLeft(endsAt, now)`, `readTimer(storage, now): { durationS; endsAt: number | null }`, `writeTimer(storage, state)`, `<RestTimerBar />`, `useWakeLock(active)`
- [x] Failing tests, then the code, then commit.

### Task 3: The screen
**Files:** Create `exercise-item.tsx`, `session-summary.tsx`; modify `session-page.tsx`, `set-row.tsx`, `src/app/athlete-shell.tsx`, `src/index.css` (tokens `--highlight`, `--highlight-foreground`), both `common.json`
- [x] Build it, `npm run typecheck && npm run lint && npm run test`.
- [x] Browser check on the local copy at 390 and 320 px: the spec's rules and the first two Review Focus lines.

### Task 4: Ship
- [x] Update CLAUDE.md, full checks, PR, CI, merge.

### Task 5: Yellow and dark mode
**Files:** `src/index.css`, `index.html`, the components that use `text-primary` or `border-primary`
- [x] Tokens and media-query dark mode; look at every screen in light and dark; PR, CI, merge.
