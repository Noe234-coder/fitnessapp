// Which week a check-in is about (docs/schema-v1.md §11, step 10): the
// Monday of that week, from the device's local date. Friday to Sunday the
// week is ending, so it is this week; Monday to Thursday it is the week
// that just ended. The athlete can pick any earlier week, never a later
// one than the current week.

import {
  addDays,
  mondayOf,
  parseMondayParam,
  toLocalDate,
} from '@/features/training/weeks'

/** The week the check-in form opens on, from the local weekday. */
export function defaultCheckinWeek(now: Date): string {
  const monday = mondayOf(now)
  // getDay(): 0 = Sunday, 5 = Friday, 6 = Saturday.
  const day = now.getDay()
  const weekEnding = day === 0 || day >= 5
  return weekEnding ? monday : addDays(monday, -7)
}

/**
 * The `?week=` parameter: a date read as its Monday, up to the current
 * week. Anything else (missing, not a date, a later week) is the default.
 */
export function parseWeekParam(raw: string | null, now: Date): string {
  const monday = parseMondayParam(raw)
  if (monday === null || monday > mondayOf(now)) return defaultCheckinWeek(now)
  return monday
}

/** Whether the arrow to the next week leads to an allowed week. */
export function canGoToNextWeek(week: string, now: Date): boolean {
  return addDays(week, 7) <= mondayOf(now)
}

/**
 * Monday to Sunday of `week`, as "7–13 dic" or "Dec 7 – 13". `separator`
 * replaces the dash between the two dates, with a space on each side
 * whatever Intl put there (es gives a bare "–"): "7 al 13 dic".
 */
export function formatWeekRange(
  week: string,
  language: string,
  separator?: string,
): string {
  const parts = new Intl.DateTimeFormat(language, {
    day: 'numeric',
    month: 'short',
  }).formatRangeToParts(toLocalDate(week), toLocalDate(addDays(week, 6)))
  const firstEnd = parts.findIndex((part) => part.source === 'endRange')
  return parts
    .map((part, index) =>
      separator !== undefined &&
      index === firstEnd - 1 &&
      part.type === 'literal' &&
      part.source === 'shared'
        ? ` ${separator.trim()} `
        : part.value,
    )
    .join('')
}
