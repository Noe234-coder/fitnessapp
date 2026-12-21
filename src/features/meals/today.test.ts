import { describe, expect, it } from 'vitest'

import { msUntilNextLocalMidnight } from './today'

describe('msUntilNextLocalMidnight', () => {
  it('counts to the next local midnight', () => {
    expect(msUntilNextLocalMidnight(new Date(2026, 11, 21, 23, 59, 0))).toBe(
      60_000,
    )
    expect(msUntilNextLocalMidnight(new Date(2026, 11, 21, 0, 0, 0))).toBe(
      24 * 60 * 60 * 1000,
    )
  })
})
