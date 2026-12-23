import { describe, expect, it } from 'vitest'

import { MEASUREMENT_SITES, withChanges } from './measurement-changes'

const empty = Object.fromEntries(
  MEASUREMENT_SITES.map((site) => [site, null]),
) as Record<(typeof MEASUREMENT_SITES)[number], number | null>

describe('withChanges', () => {
  it('lists the newest first with the change vs the previous value of each site', () => {
    const rows = [
      {
        ...empty,
        id: 'm1',
        measured_on: '2026-11-01',
        navel_cm: 90,
        neck_cm: 38,
      },
      {
        ...empty,
        id: 'm3',
        measured_on: '2026-12-01',
        navel_cm: 88.5,
        neck_cm: null,
      },
      {
        ...empty,
        id: 'm2',
        measured_on: '2026-11-15',
        navel_cm: 89.2,
        neck_cm: null,
      },
    ]
    const result = withChanges(rows)
    expect(result.map((entry) => entry.row.id)).toEqual(['m3', 'm2', 'm1'])
    expect(result[0]?.changes.navel_cm).toBeCloseTo(-0.7)
    expect(result[1]?.changes.navel_cm).toBeCloseTo(-0.8)
    expect(result[2]?.changes.navel_cm).toBeNull()
    // A site measured only once has no change; a missing value has none.
    expect(result[2]?.changes.neck_cm).toBeNull()
    expect(result[0]?.changes.neck_cm).toBeNull()
  })

  it('compares with the latest older measurement that has the site', () => {
    const rows = [
      { ...empty, id: 'm1', measured_on: '2026-11-01', chest_cm: 100 },
      { ...empty, id: 'm2', measured_on: '2026-11-15', chest_cm: null },
      { ...empty, id: 'm3', measured_on: '2026-12-01', chest_cm: 101.5 },
    ]
    expect(withChanges(rows)[0]?.changes.chest_cm).toBeCloseTo(1.5)
  })
})
