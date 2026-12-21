import { describe, expect, it } from 'vitest'

import type { DailyRow } from './daily-cache'
import { weekDates, weeklySummary } from './weekly-summary'

function row(recorded_on: string, values: Partial<DailyRow> = {}): DailyRow {
  return {
    athlete_id: 'u1',
    recorded_on,
    fasted_weight_kg: null,
    steps: null,
    sleep_minutes: null,
    stress: null,
    ...values,
  }
}

// The same rows are checked against the daily_metrics_weekly view on the
// local database (see the step 9 plan, Task 4): avg_weight_kg 80.13,
// avg_steps 1501, avg_sleep_minutes 421, avg_stress 2.3, weight_days 2,
// weight_change_kg -0.88.
const rows: DailyRow[] = [
  row('2026-11-23', { fasted_weight_kg: 81 }),
  row('2026-11-24', { fasted_weight_kg: 81.01 }),
  row('2026-11-30', { steps: 5000 }),
  row('2026-12-07', {
    fasted_weight_kg: 80.1,
    steps: 1000,
    sleep_minutes: 420,
    stress: 2,
  }),
  row('2026-12-08', {
    fasted_weight_kg: 80.15,
    steps: 2001,
    sleep_minutes: 421,
    stress: 3,
  }),
  row('2026-12-09', { stress: 2 }),
  row('2026-12-13', { stress: 2 }),
  row('2026-12-11'),
  row('2026-12-14', { fasted_weight_kg: 70, stress: 10 }),
]

describe('weeklySummary', () => {
  it('matches the daily_metrics_weekly view', () => {
    expect(weeklySummary(rows, '2026-12-07')).toEqual({
      avgWeightKg: 80.13,
      avgSteps: 1501,
      avgSleepMinutes: 421,
      avgStress: 2.3,
      weightDays: 2,
      weightChangeKg: -0.88,
    })
  })

  it('compares with the latest earlier week that has a weight', () => {
    expect(weeklySummary(rows, '2026-12-14').weightChangeKg).toBe(-10.13)
  })

  it('has no change for the first week with a weight', () => {
    expect(weeklySummary(rows, '2026-11-23')).toEqual({
      avgWeightKg: 81.01,
      avgSteps: null,
      avgSleepMinutes: null,
      avgStress: null,
      weightDays: 2,
      weightChangeKg: null,
    })
  })

  it('has no averages or change for a week without values', () => {
    expect(weeklySummary(rows, '2026-11-30')).toEqual({
      avgWeightKg: null,
      avgSteps: 5000,
      avgSleepMinutes: null,
      avgStress: null,
      weightDays: 0,
      weightChangeKg: null,
    })
    expect(weeklySummary([], '2026-12-07').weightDays).toBe(0)
  })
})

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
