import { describe, expect, it } from 'vitest'

import { formatLastWeek, lastWeekLog } from './last-week'

const log = (
  week: number,
  setNumber: number,
  reps: number | null,
  weight: number | null,
) => ({ program_week: week, set_number: setNumber, reps, weight_kg: weight })

describe('lastWeekLog', () => {
  const logs = [
    log(1, 1, 8, 60),
    log(2, 1, 9, 60),
    log(2, 2, 7, 60),
    log(4, 1, 10, 62.5),
    log(5, 1, 6, 65),
  ]

  it('takes the previous week when it has the set', () => {
    expect(lastWeekLog(logs, 5, 1)).toEqual({
      week: 4,
      reps: 10,
      weight_kg: 62.5,
    })
  })

  it('goes back to the latest earlier week with that set', () => {
    expect(lastWeekLog(logs, 4, 1)).toEqual({ week: 2, reps: 9, weight_kg: 60 })
    expect(lastWeekLog(logs, 5, 2)).toEqual({ week: 2, reps: 7, weight_kg: 60 })
  })

  it('never looks at the same or later weeks', () => {
    expect(lastWeekLog(logs, 1, 1)).toBeNull()
    expect(lastWeekLog([log(3, 1, 8, 60)], 3, 1)).toBeNull()
  })

  it('ignores a set saved with neither value', () => {
    expect(
      lastWeekLog([log(1, 1, 8, 60), log(2, 1, null, null)], 3, 1),
    ).toEqual({ week: 1, reps: 8, weight_kg: 60 })
  })
})

describe('formatLastWeek', () => {
  const format = {
    number: (value: number) => String(value).replace('.', ','),
    weekPrefix: (week: number) => `S${week}`,
  }

  it('shows reps × weight, with the week when it is not the previous one', () => {
    expect(formatLastWeek({ week: 2, reps: 8, weight_kg: 60 }, 3, format)).toBe(
      '8 × 60',
    )
    expect(
      formatLastWeek({ week: 1, reps: 11.5, weight_kg: 57.5 }, 3, format),
    ).toBe('S1: 11,5 × 57,5')
  })

  it('shows what is there when one value is missing', () => {
    expect(
      formatLastWeek({ week: 2, reps: 12, weight_kg: null }, 3, format),
    ).toBe('12')
    expect(
      formatLastWeek({ week: 2, reps: null, weight_kg: 40 }, 3, format),
    ).toBe('— × 40')
  })
})
