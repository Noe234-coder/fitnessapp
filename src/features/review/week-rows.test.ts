import { describe, expect, it } from 'vitest'

import { rowsByDate, weekDates } from './week-rows'

describe('weekDates', () => {
  it('lists Monday to Sunday', () => {
    expect(weekDates('2026-12-28')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ])
  })
})

describe('rowsByDate', () => {
  it('puts each row on its day, null for days without one', () => {
    const rows = [
      { recorded_on: '2026-12-16', steps: 8000 },
      { recorded_on: '2026-12-14', steps: 7000 },
      { recorded_on: '2026-12-21', steps: 1 },
    ]
    const week = rowsByDate('2026-12-14', rows, (row) => row.recorded_on)
    expect(week).toHaveLength(7)
    expect(week[0]).toEqual({ date: '2026-12-14', row: rows[1] })
    expect(week[1]).toEqual({ date: '2026-12-15', row: null })
    expect(week[2]?.row).toBe(rows[0])
    expect(week[6]).toEqual({ date: '2026-12-20', row: null })
  })
})
