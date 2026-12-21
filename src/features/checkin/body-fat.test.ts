import { describe, expect, it } from 'vitest'

import { bodyFatPct, profileGap } from './body-fat'

// Expected numbers were computed by Postgres with the expression of the
// body_fat_estimates view (supabase/migrations/…_create_views.sql), so the
// client and the view agree to the hundredth.
describe('bodyFatPct (US Navy, inch version, D11)', () => {
  it('men: navel and neck, pinned to the view', () => {
    const man = { sex: 'male', height_cm: 180 }
    expect(bodyFatPct(man, { navel_cm: 85, neck_cm: 38, hip_cm: null })).toBe(
      16.15,
    )
    expect(
      bodyFatPct(
        { sex: 'male', height_cm: 176.5 },
        { navel_cm: 92.5, neck_cm: 39.5, hip_cm: 101 },
      ),
    ).toBe(21.24)
  })

  it('women: navel, hip and neck, pinned to the view', () => {
    expect(
      bodyFatPct(
        { sex: 'female', height_cm: 165 },
        { navel_cm: 75, neck_cm: 32, hip_cm: 95 },
      ),
    ).toBe(27.71)
    expect(
      bodyFatPct(
        { sex: 'female', height_cm: 162 },
        { navel_cm: 71.3, neck_cm: 31.2, hip_cm: 98.6 },
      ),
    ).toBe(28.85)
  })

  it('null when an input is missing', () => {
    const m = { navel_cm: 85, neck_cm: 38, hip_cm: 95 }
    expect(bodyFatPct(null, m)).toBeNull()
    expect(bodyFatPct({ sex: null, height_cm: 180 }, m)).toBeNull()
    expect(bodyFatPct({ sex: 'male', height_cm: null }, m)).toBeNull()
    expect(
      bodyFatPct({ sex: 'male', height_cm: 180 }, { ...m, neck_cm: null }),
    ).toBeNull()
    expect(
      bodyFatPct({ sex: 'male', height_cm: 180 }, { ...m, navel_cm: null }),
    ).toBeNull()
    expect(
      bodyFatPct({ sex: 'female', height_cm: 165 }, { ...m, hip_cm: null }),
    ).toBeNull()
  })

  it('null when a log argument is not positive', () => {
    expect(
      bodyFatPct(
        { sex: 'male', height_cm: 180 },
        { navel_cm: 38, neck_cm: 38, hip_cm: null },
      ),
    ).toBeNull()
    expect(
      bodyFatPct(
        { sex: 'male', height_cm: 180 },
        { navel_cm: 30, neck_cm: 38, hip_cm: null },
      ),
    ).toBeNull()
  })
})

describe('profileGap', () => {
  it('says what the trainer has not recorded yet', () => {
    expect(profileGap({ sex: 'male', height_cm: 180 })).toBe('none')
    expect(profileGap({ sex: 'male', height_cm: null })).toBe('height')
    expect(profileGap({ sex: null, height_cm: 180 })).toBe('sex')
    expect(profileGap({ sex: null, height_cm: null })).toBe('both')
    expect(profileGap(null)).toBe('both')
  })
})
