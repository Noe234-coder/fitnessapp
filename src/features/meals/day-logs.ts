import type { MealLogRow, MealLogsData } from './meal-logs-cache'

/**
 * Which cached meal logs cover `date`: the 90-day window, or, for an older
 * date, its own one-day query (needsDayQuery). `rows` is null while the
 * covering query has no data: the ticks of that date are unknown, so the
 * screen must not let him tick (an upsert of option 1 could overwrite the
 * option saved on the server).
 */
export function logsForDate(
  window: MealLogsData | undefined,
  day: MealLogsData | undefined,
  date: string,
): { rows: MealLogRow[] | null; needsDayQuery: boolean } {
  if (!window) return { rows: null, needsDayQuery: false }
  if (window.since === null || date >= window.since) {
    return { rows: window.rows, needsDayQuery: false }
  }
  return { rows: day?.rows ?? null, needsDayQuery: true }
}
