import { describe, expect, it } from 'vitest'

import {
  badgesByAthlete,
  compareTimestamps,
  reviewState,
} from './checkin-status'

describe('reviewState', () => {
  it('is new without a review', () => {
    expect(reviewState({ updated_at: '2026-12-18T10:00:00+00:00' }, null)).toBe(
      'new',
    )
  })

  it('is reviewed when the check-in has not changed since', () => {
    expect(
      reviewState(
        { updated_at: '2026-12-18T10:00:00.5+00:00' },
        { reviewed_at: '2026-12-18T11:00:00+00:00' },
      ),
    ).toBe('reviewed')
    // The same instant (written in one transaction) is not "after".
    expect(
      reviewState(
        { updated_at: '2026-12-18T10:00:00.123456+00:00' },
        { reviewed_at: '2026-12-18T10:00:00.123456+00:00' },
      ),
    ).toBe('reviewed')
  })

  it('is updated when the check-in changed after the review', () => {
    expect(
      reviewState(
        { updated_at: '2026-12-18T12:00:00+00:00' },
        { reviewed_at: '2026-12-18T11:00:00+00:00' },
      ),
    ).toBe('updated')
  })

  it('compares microseconds', () => {
    expect(
      compareTimestamps(
        '2026-12-18T10:00:00.123457+00:00',
        '2026-12-18T10:00:00.123456+00:00',
      ),
    ).toBeGreaterThan(0)
    expect(
      compareTimestamps(
        '2026-12-18T10:00:00+00:00',
        '2026-12-18T10:00:00.1+00:00',
      ),
    ).toBeLessThan(0)
  })
})

describe('badgesByAthlete', () => {
  const today = '2026-12-14'
  const checkin = (
    id: string,
    athlete: string,
    week: string,
    updated = '2026-12-18T10:00:00+00:00',
  ) => ({ id, athlete_id: athlete, week_starts_on: week, updated_at: updated })

  it('counts new and updated check-ins of the last 4 weeks (this one and 3 before) per athlete', () => {
    const badges = badgesByAthlete(
      [
        checkin('c1', 'a1', '2026-12-14'),
        checkin('c2', 'a1', '2026-12-07'),
        // The 4 weeks are this one and the 3 before: 2026-11-23 is the first.
        checkin('c3', 'a1', '2026-11-23', '2026-12-18T12:00:00+00:00'),
        checkin('c4', 'a2', '2026-12-07'),
        // 4 weeks before this week's Monday: outside the window.
        checkin('c5', 'a1', '2026-11-16'),
      ],
      [
        { weekly_checkin_id: 'c2', reviewed_at: '2026-12-18T11:00:00+00:00' },
        { weekly_checkin_id: 'c3', reviewed_at: '2026-12-18T11:00:00+00:00' },
        { weekly_checkin_id: 'c4', reviewed_at: '2026-12-18T11:00:00+00:00' },
      ],
      today,
    )
    expect(badges.get('a1')).toEqual({ newCount: 1, updatedCount: 1 })
    expect(badges.get('a2')).toBeUndefined()
  })

  it('has no entry for an athlete without check-ins', () => {
    expect(badgesByAthlete([], [], today).size).toBe(0)
  })
})
