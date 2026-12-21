// "Last activity" of an athlete in the trainer's list (spec "Athletes
// list"): the latest of his session, daily metric, meal log and
// measurement dates, and the local date of his latest check-in write.

import { localDateString } from '@/features/training/weeks'

export type ActivityRow = {
  last_session_on: string | null
  last_daily_on: string | null
  last_meal_on: string | null
  last_measurement_on: string | null
  last_checkin_at: string | null
}

const DAY_MS = 24 * 60 * 60 * 1000

/** The latest activity date (`YYYY-MM-DD`), or null without any. */
export function lastActivityOn(
  row: ActivityRow | null,
  localDateOf: (timestamp: string) => string = (timestamp) =>
    localDateString(new Date(timestamp)),
): string | null {
  if (row === null) return null
  const dates = [
    row.last_session_on,
    row.last_daily_on,
    row.last_meal_on,
    row.last_measurement_on,
    row.last_checkin_at === null ? null : localDateOf(row.last_checkin_at),
  ].filter((date): date is string => date !== null)
  return dates.reduce<string | null>(
    (latest, date) => (latest === null || date > latest ? date : latest),
    null,
  )
}

function dayNumber(date: string): number {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number)
  return Math.round(Date.UTC(year, month - 1, day) / DAY_MS)
}

/** Calendar days from `from` to `to` (both `YYYY-MM-DD`). */
export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from)
}
