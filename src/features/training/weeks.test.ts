import { describe, expect, it } from 'vitest'

import {
  addDays,
  blockInEffect,
  localDateString,
  mondayOf,
  parseMondayParam,
  programWeekOf,
  weekTiming,
} from './weeks'

describe('dates', () => {
  it('uses the local calendar date', () => {
    expect(localDateString(new Date(2026, 11, 7, 23, 59))).toBe('2026-12-07')
    expect(localDateString(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01')
  })

  it('finds the Monday of a week', () => {
    expect(mondayOf(new Date(2026, 11, 20, 22))).toBe('2026-12-14') // Sunday
    expect(mondayOf(new Date(2026, 11, 14, 0, 1))).toBe('2026-12-14') // Monday
    expect(mondayOf(new Date(2026, 11, 17))).toBe('2026-12-14') // Thursday
    expect(mondayOf(new Date(2027, 0, 2))).toBe('2026-12-28') // across a year
  })

  it('adds days across months and DST changes', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04')
    expect(addDays('2026-03-23', 7)).toBe('2026-03-30')
    expect(addDays('2026-01-05', -7)).toBe('2025-12-29')
  })
})

describe('programWeekOf', () => {
  it('counts weeks from the block start (D6)', () => {
    expect(programWeekOf('2026-12-07', '2026-12-07')).toBe(1)
    expect(programWeekOf('2026-12-07', '2026-12-14')).toBe(2)
    expect(programWeekOf('2026-11-02', '2026-12-14')).toBe(7)
  })

  it('is 0 or less before the block starts', () => {
    expect(programWeekOf('2026-12-14', '2026-12-07')).toBe(0)
    expect(programWeekOf('2026-12-21', '2026-12-07')).toBe(-1)
  })
})

describe('blockInEffect', () => {
  const old = { id: 'old', status: 'archived', starts_on: '2026-11-02' }
  const next = { id: 'next', status: 'active', starts_on: '2026-12-21' }
  const draft = { id: 'draft', status: 'draft', starts_on: '2026-12-14' }
  const blocks = [next, old, draft]

  it('keeps the old block until the new one starts', () => {
    expect(blockInEffect(blocks, '2026-12-14')).toBe(old)
    expect(blockInEffect(blocks, '2026-12-21')).toBe(next)
    expect(blockInEffect(blocks, '2027-01-04')).toBe(next)
  })

  it('ignores drafts and blocks without a start', () => {
    expect(
      blockInEffect(
        [draft, { id: 'x', status: 'archived', starts_on: null }],
        '2026-12-21',
      ),
    ).toBeNull()
  })

  it('is null before the first block', () => {
    expect(blockInEffect(blocks, '2026-10-26')).toBeNull()
  })
})

describe('weekTiming', () => {
  it('compares a week with the current one', () => {
    expect(weekTiming('2026-12-07', '2026-12-14')).toBe('past')
    expect(weekTiming('2026-12-14', '2026-12-14')).toBe('current')
    expect(weekTiming('2026-12-21', '2026-12-14')).toBe('future')
  })
})

describe('parseMondayParam', () => {
  it('reads a date as the Monday of its week', () => {
    expect(parseMondayParam('2026-12-14')).toBe('2026-12-14')
    expect(parseMondayParam('2026-12-17')).toBe('2026-12-14')
  })

  it('ignores anything that is not a real date', () => {
    expect(parseMondayParam(null)).toBeNull()
    expect(parseMondayParam('2026-02-30')).toBeNull()
    expect(parseMondayParam('hoy')).toBeNull()
  })
})
