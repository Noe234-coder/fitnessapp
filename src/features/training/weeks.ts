// Calendar weeks and program weeks (docs/schema-v1.md D6; spec "Week view").
// Dates are local calendar dates as `YYYY-MM-DD` strings, from the device's
// clock: an athlete's week starts on his Monday, not UTC's.

const DAY_MS = 24 * 60 * 60 * 1000

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** The local calendar date of `date`, as `YYYY-MM-DD`. */
export function localDateString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Days since 1970-01-01 of a `YYYY-MM-DD` date (no time zone involved). */
function dayNumber(date: string): number {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number)
  return Math.round(Date.UTC(year, month - 1, day) / DAY_MS)
}

function fromDayNumber(days: number): string {
  const date = new Date(days * DAY_MS)
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

export function addDays(date: string, days: number): string {
  return fromDayNumber(dayNumber(date) + days)
}

/** The Monday of the local week `date` falls in. */
export function mondayOf(date: Date): string {
  const today = localDateString(date)
  // getDay(): 0 = Sunday … 6 = Saturday.
  const sinceMonday = (date.getDay() + 6) % 7
  return addDays(today, -sinceMonday)
}

/**
 * The program week of the calendar week starting on `monday`, for a block
 * starting on `startsOn` (a Monday): `floor(days / 7) + 1`. 0 or less
 * before the block starts.
 */
export function programWeekOf(startsOn: string, monday: string): number {
  return Math.floor((dayNumber(monday) - dayNumber(startsOn)) / 7) + 1
}

/** The Monday of program week `week` of a block starting on `startsOn`. */
export function mondayOfProgramWeek(startsOn: string, week: number): string {
  return addDays(startsOn, (week - 1) * 7)
}

/**
 * The block in effect for the week starting on `monday`: the non-draft
 * mesocycle with the latest `starts_on` on or before it. A block activated
 * early (the old one is archived at once) takes over only on its start.
 */
export function blockInEffect<
  T extends { status: string; starts_on: string | null },
>(blocks: readonly T[], monday: string): T | null {
  let best: T | null = null
  for (const block of blocks) {
    if (block.status === 'draft' || block.starts_on === null) continue
    if (block.starts_on > monday) continue
    if (best === null || block.starts_on > (best.starts_on ?? '')) best = block
  }
  return best
}

export type WeekTiming = 'past' | 'current' | 'future'

export function weekTiming(monday: string, todayMonday: string): WeekTiming {
  if (monday < todayMonday) return 'past'
  return monday === todayMonday ? 'current' : 'future'
}

/**
 * The `?on=` parameter of the week view: a `YYYY-MM-DD` date, read as the
 * Monday of its week. Null when missing or not a real date.
 */
export function parseMondayParam(raw: string | null): string | null {
  if (raw === null || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null
  const [year = 0, month = 1, day = 1] = raw.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  if (localDateString(date) !== raw) return null
  return mondayOf(date)
}

/** A `YYYY-MM-DD` date as a local Date at midnight, for formatting. */
export function toLocalDate(date: string): Date {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number)
  return new Date(year, month - 1, day)
}
