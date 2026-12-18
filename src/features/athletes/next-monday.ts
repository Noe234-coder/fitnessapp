// Calendar dates for a mesocycle's start (docs/schema-v1.md D6: program week 1
// starts on a Monday). Everything here works on the device's local date: a
// trainer assigning a block on Sunday night means "tomorrow", whatever the
// UTC date is. So no toISOString(), which converts to UTC first.

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

function pad(value: number, length: number): string {
  return String(value).padStart(length, '0')
}

/** A local date as `YYYY-MM-DD`. */
export function toIsoDate(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`
}

/**
 * The first Monday after `today` (local date), as `YYYY-MM-DD`. From a
 * Monday it is the following one, a week later: a block assigned today
 * starts next week.
 */
export function nextMonday(today: Date): string {
  // getDay() is 0 for Sunday; (getDay() + 6) % 7 counts days since Monday.
  const daysAhead = 7 - ((today.getDay() + 6) % 7)
  const monday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + daysAhead,
  )
  return toIsoDate(monday)
}

/**
 * The local date (midnight) that `iso` names, or null unless it is a real
 * calendar date written as `YYYY-MM-DD` (what a date input gives).
 */
export function parseIsoDate(iso: string): Date | null {
  const match = ISO_DATE.exec(iso)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const date = new Date(year, month, day)
  // An impossible date (2026-02-30) rolls over to another day.
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null
  }
  return date
}

/** True when `iso` is a real `YYYY-MM-DD` date that falls on a Monday. */
export function isMonday(iso: string): boolean {
  return parseIsoDate(iso)?.getDay() === 1
}
