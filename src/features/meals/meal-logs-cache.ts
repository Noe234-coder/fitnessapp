import {
  applyOverlay,
  applySentRow,
  type OutboxEntry,
} from '@/lib/offline/outbox-rules'

// The athlete's cached meal logs, and how the outbox changes them: pending
// ticks drawn on top (overlay), and a sent row written into the cache before
// its entry goes (meals-cache-updates.ts).

/** A ticked meal, known by its natural key (the client never uses its id). */
export type MealLogRow = {
  athlete_id: string
  meal_id: string
  logged_on: string
  meal_option_id: string | null
}

export type MealLogsData = {
  /**
   * The first date the rows cover (the last 90 days), or null for the
   * rows of one older date.
   */
  since: string | null
  rows: MealLogRow[]
}

export const MEAL_LOG_COLUMNS = [
  'athlete_id',
  'meal_id',
  'logged_on',
  'meal_option_id',
] as const

function pick(row: Record<string, unknown>): MealLogRow {
  return Object.fromEntries(
    MEAL_LOG_COLUMNS.map((column) => [column, row[column] ?? null]),
  ) as MealLogRow
}

/** The meal logs with the pending outbox entries applied on top. */
export function overlayMealLogs(
  rows: readonly MealLogRow[],
  entries: readonly OutboxEntry[],
): MealLogRow[] {
  return applyOverlay(rows, entries, 'meal_logs')
}

/** The cache after the server accepted `entry` (null row for a delete). */
export function applySentMealLog(
  data: MealLogsData,
  entry: OutboxEntry,
  row: Record<string, unknown> | null,
): MealLogsData {
  if (entry.table !== 'meal_logs') return data
  return {
    ...data,
    rows: applySentRow(data.rows, entry, row === null ? null : pick(row)),
  }
}
