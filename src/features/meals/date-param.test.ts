import { describe, expect, it } from 'vitest'

import { parseDateParam } from './date-param'

describe('parseDateParam', () => {
  it('reads a real local date', () => {
    expect(parseDateParam('2026-12-12')).toBe('2026-12-12')
    expect(parseDateParam('2028-02-29')).toBe('2028-02-29')
  })

  it('is null for anything else', () => {
    expect(parseDateParam(null)).toBeNull()
    expect(parseDateParam('')).toBeNull()
    expect(parseDateParam('x')).toBeNull()
    expect(parseDateParam('2026-02-30')).toBeNull()
    expect(parseDateParam('2026-12-1')).toBeNull()
  })
})
