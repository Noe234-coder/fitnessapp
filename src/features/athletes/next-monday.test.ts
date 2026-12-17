import { describe, expect, it } from 'vitest'

import { isMonday, nextMonday, parseIsoDate } from './next-monday'

// Dates are built from local parts (new Date(y, m, d, h)), like the device's
// "today": the answer must not depend on the time zone the tests run in.

describe('nextMonday', () => {
  it('from a Sunday returns the next day', () => {
    expect(nextMonday(new Date(2026, 11, 20, 12))).toBe('2026-12-21')
  })

  it('from a Monday returns the following Monday, not the same day', () => {
    expect(nextMonday(new Date(2026, 11, 21, 12))).toBe('2026-12-28')
  })

  it('from a mid-week day returns the Monday after it', () => {
    expect(nextMonday(new Date(2026, 11, 23, 12))).toBe('2026-12-28')
  })

  it('uses the local date late at night and early in the morning', () => {
    // In UTC+1 these are Sunday 22:30 UTC and Monday 00:30 UTC: a UTC-based
    // answer would be off by a week for one of them.
    expect(nextMonday(new Date(2026, 11, 20, 23, 30))).toBe('2026-12-21')
    expect(nextMonday(new Date(2026, 11, 21, 0, 30))).toBe('2026-12-28')
  })

  it('crosses months and years', () => {
    expect(nextMonday(new Date(2027, 0, 1, 12))).toBe('2027-01-04')
    expect(nextMonday(new Date(2026, 1, 27, 12))).toBe('2026-03-02')
  })
})

describe('isMonday', () => {
  it('accepts a Monday', () => {
    expect(isMonday('2026-12-21')).toBe(true)
    expect(isMonday('2027-01-04')).toBe(true)
  })

  it('rejects other days', () => {
    expect(isMonday('2026-12-20')).toBe(false)
    expect(isMonday('2026-12-23')).toBe(false)
    expect(isMonday('2026-12-27')).toBe(false)
  })

  it('rejects text that is not a real ISO date', () => {
    expect(isMonday('')).toBe(false)
    expect(isMonday('2026-12-21T00:00')).toBe(false)
    expect(isMonday('21/12/2026')).toBe(false)
    expect(isMonday('2026-02-30')).toBe(false)
    expect(isMonday('2026-13-01')).toBe(false)
  })
})

describe('parseIsoDate', () => {
  it('returns the local midnight of the date', () => {
    expect(parseIsoDate('2026-12-21')).toEqual(new Date(2026, 11, 21))
  })

  it('returns null for anything else', () => {
    expect(parseIsoDate('2026-02-29')).toBeNull()
    expect(parseIsoDate('2026-1-5')).toBeNull()
    expect(parseIsoDate('')).toBeNull()
  })
})
