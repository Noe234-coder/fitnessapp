import { describe, expect, it } from 'vitest'

import { logsForDate } from './day-logs'
import type { MealLogRow, MealLogsData } from './meal-logs-cache'

const row: MealLogRow = {
  athlete_id: 'u1',
  meal_id: 'm1',
  logged_on: '2026-12-12',
  meal_option_id: null,
}
const window: MealLogsData = { since: '2026-09-22', rows: [row] }

describe('logsForDate', () => {
  it('is not loaded before the window query has data', () => {
    expect(logsForDate(undefined, undefined, '2026-12-12')).toEqual({
      rows: null,
      needsDayQuery: false,
    })
  })

  it('uses the window for a date inside it', () => {
    expect(logsForDate(window, undefined, '2026-12-12')).toEqual({
      rows: [row],
      needsDayQuery: false,
    })
    expect(logsForDate(window, undefined, '2026-09-22').needsDayQuery).toBe(
      false,
    )
  })

  it('needs the one-day query for an older date, not loaded until it has data', () => {
    expect(logsForDate(window, undefined, '2026-09-21')).toEqual({
      rows: null,
      needsDayQuery: true,
    })
    const day: MealLogsData = { since: null, rows: [] }
    expect(logsForDate(window, day, '2026-09-21')).toEqual({
      rows: [],
      needsDayQuery: true,
    })
  })
})
