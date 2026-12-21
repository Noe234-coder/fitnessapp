import { addDays, toLocalDate } from '@/features/training/weeks'

import type { DailyRow } from './daily-cache'

// The weekly summary of the Diario screen, with the exact math of the
// daily_metrics_weekly view (supabase/migrations/…_create_views.sql), so
// the phone and the trainer see the same numbers: averages over the values
// logged (nulls ignored, like avg), rounded like Postgres round(numeric)
// (halves away from zero) to 2 decimals (weight), whole numbers (steps,
// sleep minutes) and 1 decimal (stress); the change is this week's rounded
// weight minus the rounded weight of the latest earlier week with one.
// Sums are taken in integer units (cents, tenths), so there is no float
// noise: a quotient of integers is exact or far from a half.

export type WeeklySummary = {
  avgWeightKg: number | null
  avgSteps: number | null
  avgSleepMinutes: number | null
  avgStress: number | null
  weightDays: number
  weightChangeKg: number | null
}

/** The seven dates of the week starting on `monday`. */
export function weekDates(monday: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index))
}

/** The Monday of a `YYYY-MM-DD` date's week. */
export function mondayOfDate(date: string): string {
  return addDays(date, -((toLocalDate(date).getDay() + 6) % 7))
}

/**
 * The rounded average of `values` scaled by 10^digits, as an integer
 * (80.125 kg with 2 digits → 8013), or null without values.
 */
function scaledAverage(
  values: readonly (number | null)[],
  digits: number,
): number | null {
  const scale = 10 ** digits
  const present = values.filter((value): value is number => value !== null)
  if (present.length === 0) return null
  // Each value has at most `digits` decimals (the column's scale).
  const sum = present.reduce(
    (total, value) => total + Math.round(value * scale),
    0,
  )
  return Math.round(sum / present.length)
}

/** The average weight of one week's rows, in cents of a kg. */
function weightCents(rows: readonly DailyRow[]): number | null {
  return scaledAverage(
    rows.map((row) => row.fasted_weight_kg),
    2,
  )
}

export function weeklySummary(
  rows: readonly DailyRow[],
  monday: string,
): WeeklySummary {
  const sunday = addDays(monday, 6)
  const week = rows.filter(
    (row) => row.recorded_on >= monday && row.recorded_on <= sunday,
  )
  const cents = weightCents(week)
  const stressTenths = scaledAverage(
    week.map((row) => row.stress),
    1,
  )

  let weightChangeKg: number | null = null
  if (cents !== null) {
    const earlier = new Map<string, DailyRow[]>()
    for (const row of rows) {
      if (row.recorded_on >= monday || row.fasted_weight_kg === null) continue
      const start = mondayOfDate(row.recorded_on)
      earlier.set(start, [...(earlier.get(start) ?? []), row])
    }
    const latest = [...earlier.keys()].sort().at(-1)
    const previous = latest ? weightCents(earlier.get(latest) ?? []) : null
    if (previous !== null) weightChangeKg = (cents - previous) / 100
  }

  return {
    avgWeightKg: cents === null ? null : cents / 100,
    avgSteps: scaledAverage(
      week.map((row) => row.steps),
      0,
    ),
    avgSleepMinutes: scaledAverage(
      week.map((row) => row.sleep_minutes),
      0,
    ),
    avgStress: stressTenths === null ? null : stressTenths / 10,
    weightDays: week.filter((row) => row.fasted_weight_kg !== null).length,
    weightChangeKg,
  }
}
