import { cleanFloat } from '@/features/nutrition/decimal'

/** The sites of `body_measurements`, in the order the table shows them. */
export const MEASUREMENT_SITES = [
  'chest_cm',
  'biceps_left_cm',
  'biceps_right_cm',
  'upper_abdomen_cm',
  'navel_cm',
  'hip_cm',
  'glute_cm',
  'quad_left_cm',
  'quad_right_cm',
  'calf_left_cm',
  'calf_right_cm',
  'neck_cm',
] as const

export type MeasurementSite = (typeof MEASUREMENT_SITES)[number]

export type MeasurementLike = { measured_on: string } & Record<
  MeasurementSite,
  number | null
>

/**
 * The measurements newest first, each with the change of every site vs the
 * latest older measurement that has that site (null when there is none, or
 * the site is empty on this one).
 */
export function withChanges<T extends MeasurementLike>(
  rows: readonly T[],
): { row: T; changes: Record<MeasurementSite, number | null> }[] {
  const oldestFirst = [...rows].sort((a, b) =>
    a.measured_on.localeCompare(b.measured_on),
  )
  const previous = new Map<MeasurementSite, number>()
  const result = oldestFirst.map((row) => {
    const changes = {} as Record<MeasurementSite, number | null>
    for (const site of MEASUREMENT_SITES) {
      const value = row[site]
      const before = previous.get(site)
      changes[site] =
        value === null || before === undefined
          ? null
          : cleanFloat(value - before)
      if (value !== null) previous.set(site, value)
    }
    return { row, changes }
  })
  return result.reverse()
}
