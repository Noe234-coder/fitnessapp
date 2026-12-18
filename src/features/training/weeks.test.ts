import { describe, expect, it } from 'vitest'

import {
  addDays,
  blockCandidates,
  blockInEffect,
  neededBlockIds,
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
  const C = { id: 'C', status: 'archived', starts_on: '2026-12-07' }
  const N = { id: 'N', status: 'active', starts_on: '2027-01-04' }
  const draft = { id: 'draft', status: 'draft', starts_on: '2026-12-14' }
  const blocks = [N, C, draft]

  it('keeps the old block until the new one starts', () => {
    expect(blockInEffect(blocks, '2026-12-14')).toBe(C)
    expect(blockInEffect(blocks, '2027-01-04')).toBe(N)
    expect(blockInEffect(blocks, '2027-02-01')).toBe(N)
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
    expect(blockInEffect(blocks, '2026-11-30')).toBeNull()
  })

  it('ignores a future block replaced by another one (scenario A)', () => {
    // C active, then N (Jan 4) activated, then N2 (Jan 4) activated:
    // activate_mesocycle archived C, then N.
    const N1 = { id: 'N', status: 'archived', starts_on: '2027-01-04' }
    const N2 = { id: 'N2', status: 'active', starts_on: '2027-01-04' }
    const all = [N2, N1, C]
    expect(blockCandidates(all).map((block) => block.id)).toEqual(['N2', 'C'])
    expect(blockInEffect(all, '2026-12-14')).toBe(C)
    expect(blockInEffect(all, '2027-01-04')).toBe(N2)
  })

  it('ignores a future block that was undone (scenario B)', () => {
    // N (Jan 4) activated, then C activated again: N is archived.
    const C2 = { ...C, status: 'active' }
    const N1 = { id: 'N', status: 'archived', starts_on: '2027-01-04' }
    const all = [N1, C2]
    expect(blockInEffect(all, '2027-01-04')).toBe(C2)
    expect(blockInEffect(all, '2027-02-01')).toBe(C2)
  })

  it('uses the archived blocks when nothing is active (link ended)', () => {
    const old = { id: 'old', status: 'archived', starts_on: '2026-09-07' }
    const all = [C, old]
    expect(blockCandidates(all)).toEqual([C, old])
    expect(blockInEffect(all, '2026-10-05')).toBe(old)
    expect(blockInEffect(all, '2026-12-14')).toBe(C)
  })
})

describe('neededBlockIds', () => {
  const old = { id: 'old', status: 'archived', starts_on: '2026-09-07' }
  const C = { id: 'C', status: 'archived', starts_on: '2026-11-02' }
  const N = { id: 'N', status: 'active', starts_on: '2027-01-04' }

  it("caches this week's block, the next one and the previous one", () => {
    expect(neededBlockIds([N, C, old], '2026-12-14')).toEqual(['C', 'N', 'old'])
  })

  it('caches the current and previous blocks when nothing is next', () => {
    expect(neededBlockIds([N, C, old], '2027-01-11')).toEqual(['N', 'C'])
  })

  it('caches the first block before it starts', () => {
    expect(neededBlockIds([N], '2026-12-14')).toEqual(['N'])
  })

  it('never caches a superseded block', () => {
    const N1 = { id: 'N1', status: 'archived', starts_on: '2027-01-04' }
    expect(neededBlockIds([N, N1, C], '2026-12-14')).toEqual(['C', 'N'])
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
