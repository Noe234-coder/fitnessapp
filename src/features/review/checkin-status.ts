// The "reviewed" mark of a check-in (spec "Reviewed mark", "Athletes list"):
// a check-in is new without this trainer's review, and updated when the
// athlete wrote it after the review (weekly_checkins.updated_at >
// checkin_reviews.reviewed_at). Both times come from the server.

import { addDays } from '@/features/training/weeks'

export type ReviewState = 'new' | 'reviewed' | 'updated'

/**
 * Only check-ins of the last 4 weeks count for the list's badges: this
 * week's and the 3 before.
 */
export const BADGE_WINDOW_WEEKS = 4

/**
 * A Postgres timestamp as microseconds since the epoch. Date.parse keeps
 * milliseconds only, and two writes can fall in the same millisecond.
 */
function micros(timestamp: string): number {
  const match = /\.(\d+)/.exec(timestamp)
  const fraction = match ? (match[1] ?? '') : ''
  const millis = Date.parse(timestamp.replace(/\.\d+/, ''))
  return millis * 1000 + Number(fraction.padEnd(6, '0').slice(0, 6))
}

/** Negative when `a` is earlier than `b`, 0 when equal, positive after. */
export function compareTimestamps(a: string, b: string): number {
  return micros(a) - micros(b)
}

export function reviewState(
  checkin: { updated_at: string },
  review: { reviewed_at: string } | null,
): ReviewState {
  if (review === null) return 'new'
  return compareTimestamps(checkin.updated_at, review.reviewed_at) > 0
    ? 'updated'
    : 'reviewed'
}

/** The first Monday whose check-ins count for the badges. */
export function badgeWindowStart(todayMonday: string): string {
  return addDays(todayMonday, -7 * (BADGE_WINDOW_WEEKS - 1))
}

export type Badges = { newCount: number; updatedCount: number }

/**
 * Per athlete, how many of his check-ins of the last 4 weeks are new or
 * updated after this trainer's review. Athletes with neither are absent.
 */
export function badgesByAthlete(
  checkins: readonly {
    id: string
    athlete_id: string
    week_starts_on: string
    updated_at: string
  }[],
  reviews: readonly { weekly_checkin_id: string; reviewed_at: string }[],
  todayMonday: string,
): Map<string, Badges> {
  const start = badgeWindowStart(todayMonday)
  const reviewOf = new Map(reviews.map((row) => [row.weekly_checkin_id, row]))
  const result = new Map<string, Badges>()
  for (const checkin of checkins) {
    if (checkin.week_starts_on < start) continue
    const state = reviewState(checkin, reviewOf.get(checkin.id) ?? null)
    if (state === 'reviewed') continue
    const badges = result.get(checkin.athlete_id) ?? {
      newCount: 0,
      updatedCount: 0,
    }
    if (state === 'new') badges.newCount += 1
    else badges.updatedCount += 1
    result.set(checkin.athlete_id, badges)
  }
  return result
}
