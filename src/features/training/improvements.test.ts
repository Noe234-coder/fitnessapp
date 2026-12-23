import { describe, expect, it } from 'vitest'

import { bestImprovement, setImprovement } from './improvements'

const v = (reps: number | null, weight_kg: number | null) => ({
  reps,
  weight_kg,
})

describe('setImprovement', () => {
  it('more kg with the minimum reps', () => {
    expect(setImprovement(v(8, 57.5), v(10, 55), 8)).toEqual({
      kind: 'kg',
      amount: 2.5,
      before: v(10, 55),
      now: v(8, 57.5),
    })
  })

  it('more kg below the minimum reps is not one', () => {
    expect(setImprovement(v(7, 57.5), v(10, 55), 8)).toBeNull()
  })

  it('an extra set has no minimum: at least the previous reps', () => {
    expect(setImprovement(v(9, 57.5), v(10, 55), null)).toBeNull()
    expect(setImprovement(v(10, 57.5), v(10, 55), null)?.kind).toBe('kg')
  })

  it('more reps at the same kg', () => {
    expect(setImprovement(v(10, 55), v(9, 55), 8)).toMatchObject({
      kind: 'reps',
      amount: 1,
    })
  })

  it('bodyweight: reps alone', () => {
    expect(setImprovement(v(12, null), v(10, null), 8)).toMatchObject({
      kind: 'reps',
      amount: 2,
    })
  })

  it('same, less, or not comparable', () => {
    expect(setImprovement(v(9, 55), v(9, 55), 8)).toBeNull()
    expect(setImprovement(v(12, 50), v(9, 55), 8)).toBeNull()
    expect(setImprovement(v(12, 50), v(9, null), 8)).toBeNull()
    expect(setImprovement(v(12, null), v(9, 50), 8)).toBeNull()
    expect(setImprovement(v(null, 60), v(9, 55), 8)).toBeNull()
    expect(setImprovement(v(9, 55), v(null, 55), 8)).toBeNull()
  })

  it('has no floating-point noise', () => {
    expect(setImprovement(v(8, 22.3), v(8, 22.1), 8)?.amount).toBe(0.2)
  })
})

describe('bestImprovement', () => {
  const kg = (amount: number) => setImprovement(v(8, 50 + amount), v(8, 50), 8)
  const reps = (amount: number) =>
    setImprovement(v(8 + amount, 50), v(8, 50), 8)

  it('kg before reps, then the largest', () => {
    expect(bestImprovement([reps(4), kg(1), null, kg(2.5)])).toMatchObject({
      kind: 'kg',
      amount: 2.5,
    })
    expect(bestImprovement([reps(1), reps(2)])).toMatchObject({ amount: 2 })
    expect(bestImprovement([null])).toBeNull()
  })
})
