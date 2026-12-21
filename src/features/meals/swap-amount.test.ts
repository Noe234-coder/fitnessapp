import { describe, expect, it } from 'vitest'

import { swapAmount } from './swap-amount'

describe('swapAmount', () => {
  it('applies the factor to the grams', () => {
    expect(
      swapAmount(100, { factor: 1.25, factor_max: null, unit_grams: null }),
    ).toEqual({ gramsMin: 125, gramsMax: null, unitsMin: null, unitsMax: null })
  })

  it('gives a range for factor_max', () => {
    expect(
      swapAmount(200, { factor: 2, factor_max: 2.25, unit_grams: null }),
    ).toEqual({ gramsMin: 400, gramsMax: 450, unitsMin: null, unitsMax: null })
  })

  it('treats factor_max equal to factor as one value', () => {
    expect(
      swapAmount(200, { factor: 2, factor_max: 2, unit_grams: null }).gramsMax,
    ).toBeNull()
  })

  it('counts units of a target food with a unit', () => {
    const amount = swapAmount(95, {
      factor: 1,
      factor_max: null,
      unit_grams: 63,
    })
    expect(amount.gramsMin).toBe(95)
    expect(amount.unitsMin).toBeCloseTo(1.508, 3)
    expect(amount.unitsMax).toBeNull()
  })

  it('counts units for both ends of a range', () => {
    const amount = swapAmount(200, {
      factor: 2,
      factor_max: 2.25,
      unit_grams: 63,
    })
    expect(amount.unitsMin).toBeCloseTo(6.349, 3)
    expect(amount.unitsMax).toBeCloseTo(7.143, 3)
  })

  it('has no float noise', () => {
    expect(
      swapAmount(30, { factor: 1.5, factor_max: null, unit_grams: null })
        .gramsMin,
    ).toBe(45)
    expect(
      swapAmount(0.3, { factor: 1.5, factor_max: null, unit_grams: null })
        .gramsMin,
    ).toBe(0.45)
  })
})
