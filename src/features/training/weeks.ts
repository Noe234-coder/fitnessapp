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

type BlockLike = { id: string; status: string; starts_on: string | null }

/**
 * The blocks that can be in effect (spec "Week view"):
 * `activate_mesocycle()` archives the previous active block, so archived
 * blocks include superseded ones (a next block replaced by another, or
 * undone by re-activating the old one). The candidates are the active
 * block plus the archived blocks that start before it; with no active
 * block (the link ended), every archived block. Drafts and undated blocks
 * never count. Latest start first.
 */
export function blockCandidates<T extends BlockLike>(
  blocks: readonly T[],
): T[] {
  const dated = blocks.filter(
    (block) => block.status !== 'draft' && block.starts_on !== null,
  )
  const active = dated.find((block) => block.status === 'active')
  const candidates = active
    ? dated.filter(
        (block) =>
          block === active ||
          (block.status === 'archived' &&
            (block.starts_on ?? '') < (active.starts_on ?? '')),
      )
    : dated.filter((block) => block.status === 'archived')
  return candidates.sort((a, b) =>
    (b.starts_on ?? '').localeCompare(a.starts_on ?? ''),
  )
}

/**
 * The block in effect for the week starting on `monday`: the candidate
 * with the latest `starts_on` on or before it. A block activated early
 * (the old one is archived at once) takes over only on its start.
 */
export function blockInEffect<T extends BlockLike>(
  blocks: readonly T[],
  monday: string,
): T | null {
  return (
    blockCandidates(blocks).find(
      (block) => (block.starts_on ?? '') <= monday,
    ) ?? null
  )
}

/**
 * The blocks whose trees the phone keeps (spec "Offline core"): the one in
 * effect this week, the next one if it starts later, and the previous one
 * (for looking back across the change). Before the first block: that one.
 */
export function neededBlockIds<T extends BlockLike>(
  blocks: readonly T[],
  todayMonday: string,
): string[] {
  const candidates = blockCandidates(blocks)
  const current = blockInEffect(candidates, todayMonday)
  const later = candidates.filter(
    (block) => (block.starts_on ?? '') > todayMonday,
  )
  const next = later.at(-1) ?? null
  const previous = current
    ? (candidates.find(
        (block) => (block.starts_on ?? '') < (current.starts_on ?? ''),
      ) ?? null)
    : null
  return [current, next, previous]
    .filter((block): block is T => block !== null)
    .map((block) => block.id)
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
