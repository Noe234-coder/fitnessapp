import { describe, expect, it } from 'vitest'

import { daysBetween, lastActivityOn } from './last-activity'

const empty = {
  last_session_on: null,
  last_daily_on: null,
  last_meal_on: null,
  last_measurement_on: null,
  last_checkin_at: null,
}

describe('lastActivityOn', () => {
  it('is null without any activity', () => {
    expect(lastActivityOn(empty)).toBeNull()
    expect(lastActivityOn(null)).toBeNull()
  })

  it('takes the latest date of the tables', () => {
    expect(
      lastActivityOn({
        ...empty,
        last_session_on: '2026-12-15',
        last_daily_on: '2026-12-17',
        last_meal_on: '2026-12-16',
        last_measurement_on: '2026-12-01',
      }),
    ).toBe('2026-12-17')
  })

  it('uses the local date of the check-in write', () => {
    const local = (timestamp: string) =>
      timestamp.startsWith('2026-12-18T23') ? '2026-12-19' : 'other'
    expect(
      lastActivityOn(
        {
          ...empty,
          last_daily_on: '2026-12-18',
          last_checkin_at: '2026-12-18T23:30:00+00:00',
        },
        local,
      ),
    ).toBe('2026-12-19')
  })
})

describe('daysBetween', () => {
  it('counts calendar days', () => {
    expect(daysBetween('2026-12-18', '2026-12-18')).toBe(0)
    expect(daysBetween('2026-12-17', '2026-12-18')).toBe(1)
    expect(daysBetween('2026-11-28', '2026-12-03')).toBe(5)
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2)
  })
})
