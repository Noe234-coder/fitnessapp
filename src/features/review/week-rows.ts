import { addDays } from '@/features/training/weeks'

/** The seven dates (`YYYY-MM-DD`) of the week starting on `monday`. */
export function weekDates(monday: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index))
}

/** Each day of the week with its row (by `dateOf`), or null. */
export function rowsByDate<T>(
  monday: string,
  rows: readonly T[],
  dateOf: (row: T) => string,
): { date: string; row: T | null }[] {
  const byDate = new Map(rows.map((row) => [dateOf(row), row]))
  return weekDates(monday).map((date) => ({
    date,
    row: byDate.get(date) ?? null,
  }))
}
