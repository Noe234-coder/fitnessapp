import { describe, expect, it } from 'vitest'

import { athleteNavItems } from './athlete-nav'

describe('athleteNavItems', () => {
  it('gives an athlete the four tabs, in order', () => {
    expect(athleteNavItems(false).map((item) => item.to)).toEqual([
      '/training',
      '/meals',
      '/daily',
      '/checkin',
    ])
  })

  it('adds "Entrenador" (home, exact match) for a trainer', () => {
    const items = athleteNavItems(true)
    expect(items.map((item) => item.to)).toEqual([
      '/training',
      '/meals',
      '/daily',
      '/checkin',
      '/',
    ])
    expect(items.at(-1)).toMatchObject({ labelKey: 'nav.trainer', end: true })
    // The tabs stay active on their sub-pages (session, measurements).
    expect(items.slice(0, 4).every((item) => !item.end)).toBe(true)
  })
})
