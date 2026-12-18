import { describe, expect, it } from 'vitest'

import { dayStatus, isLoggedSet } from './day-status'

describe('dayStatus (D6)', () => {
  it('is done when the session is completed', () => {
    expect(
      dayStatus({ completed_at: '2026-12-15T10:00:00Z', setCount: 0 }, 'past'),
    ).toBe('done')
    expect(
      dayStatus(
        { completed_at: '2026-12-15T10:00:00Z', setCount: 12 },
        'current',
      ),
    ).toBe('done')
  })

  it('is incomplete for a session with sets but not completed', () => {
    expect(dayStatus({ completed_at: null, setCount: 3 }, 'past')).toBe(
      'incomplete',
    )
    expect(dayStatus({ completed_at: null, setCount: 3 }, 'current')).toBe(
      'incomplete',
    )
  })

  it('is pending with no session in the current or a future week', () => {
    expect(dayStatus(null, 'current')).toBe('pending')
    expect(dayStatus(null, 'future')).toBe('pending')
  })

  it('is skipped with no session in a past week', () => {
    expect(dayStatus(null, 'past')).toBe('skipped')
  })

  it('treats a session without sets or completion as no session', () => {
    expect(dayStatus({ completed_at: null, setCount: 0 }, 'past')).toBe(
      'skipped',
    )
    expect(dayStatus({ completed_at: null, setCount: 0 }, 'current')).toBe(
      'pending',
    )
  })
})

describe('isLoggedSet', () => {
  const empty = { reps: null, weight_kg: null, note: null }

  it('counts a set with reps, kg or a note', () => {
    expect(isLoggedSet({ ...empty, reps: 0 })).toBe(true)
    expect(isLoggedSet({ ...empty, weight_kg: 60 })).toBe(true)
    expect(isLoggedSet({ ...empty, note: 'dolor' })).toBe(true)
  })

  it('does not count a set with every field empty', () => {
    expect(isLoggedSet(empty)).toBe(false)
  })
})
