import {
  applyOverlay,
  applySentRow,
  type OutboxEntry,
} from '@/lib/offline/outbox-rules'

// The athlete's cached daily metrics, and how the outbox changes them:
// pending fields drawn on top (overlay), and a sent row written into the
// cache before its entry goes (daily-cache-updates.ts).

/** One day of tracking, known by its natural key. */
export type DailyRow = {
  athlete_id: string
  recorded_on: string
  fasted_weight_kg: number | null
  steps: number | null
  sleep_minutes: number | null
  stress: number | null
}

export type DailyFields = Partial<
  Pick<DailyRow, 'fasted_weight_kg' | 'steps' | 'sleep_minutes' | 'stress'>
>

export const DAILY_COLUMNS = [
  'athlete_id',
  'recorded_on',
  'fasted_weight_kg',
  'steps',
  'sleep_minutes',
  'stress',
] as const

function pick(row: Record<string, unknown>): DailyRow {
  return Object.fromEntries(
    DAILY_COLUMNS.map((column) => [column, row[column] ?? null]),
  ) as DailyRow
}

/** The days with the pending outbox entries applied on top. */
export function overlayDaily(
  rows: readonly DailyRow[],
  entries: readonly OutboxEntry[],
): DailyRow[] {
  return applyOverlay(rows, entries, 'daily_metrics')
}

/** The cache after the server accepted `entry`. */
export function applySentDaily(
  rows: readonly DailyRow[],
  entry: OutboxEntry,
  row: Record<string, unknown> | null,
): DailyRow[] {
  if (entry.table !== 'daily_metrics') return [...rows]
  return applySentRow(rows, entry, row === null ? null : pick(row))
}
