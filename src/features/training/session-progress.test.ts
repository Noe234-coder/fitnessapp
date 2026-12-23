import { describe, expect, it } from 'vitest'

import {
  exerciseProgress,
  firstIncomplete,
  isComplete,
  nextIncomplete,
} from './session-progress'

const set = (set_number: number, reps: number | null) => ({ set_number, reps })

describe('exerciseProgress', () => {
  it('counts sets with reps', () => {
    expect(exerciseProgress(3, [set(1, 9), set(2, null)])).toEqual({
      done: 1,
      total: 3,
    })
  })

  it('counts an extra set only once it has reps', () => {
    expect(exerciseProgress(2, [set(1, 9), set(2, 8), set(3, null)])).toEqual({
      done: 2,
      total: 2,
    })
    expect(exerciseProgress(2, [set(1, 9), set(2, 8), set(3, 7)])).toEqual({
      done: 3,
      total: 3,
    })
  })

  it('does not let an extra set stand in for a missing one', () => {
    const progress = exerciseProgress(2, [set(1, 9), set(3, 7)])
    expect(progress).toEqual({ done: 2, total: 3 })
    expect(isComplete(progress)).toBe(false)
  })
})

describe('first and next incomplete', () => {
  const list = [
    { done: 2, total: 2 },
    { done: 0, total: 0 },
    { done: 1, total: 3 },
    { done: 0, total: 2 },
  ]

  it('skips complete exercises and those without sets', () => {
    expect(firstIncomplete(list)).toBe(2)
    expect(nextIncomplete(list, 2)).toBe(3)
  })

  it('wraps round, and never returns the open one', () => {
    expect(nextIncomplete(list, 3)).toBe(2)
    expect(nextIncomplete([{ done: 0, total: 2 }], 0)).toBeNull()
  })

  it('is null when everything is done', () => {
    expect(firstIncomplete([{ done: 2, total: 2 }])).toBeNull()
    expect(firstIncomplete([])).toBeNull()
  })
})
