import { describe, expect, it } from 'vitest'

import {
  canGoToNextWeek,
  defaultCheckinWeek,
  formatWeekRange,
  parseWeekParam,
} from './checkin-weeks'

// 2026-12-14 is a Monday.
const at = (date: string, hour = 12) => {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number)
  return new Date(y, m - 1, d, hour)
}

describe('defaultCheckinWeek', () => {
  it('Monday to Thursday: last week', () => {
    expect(defaultCheckinWeek(at('2026-12-14', 0))).toBe('2026-12-07')
    expect(defaultCheckinWeek(at('2026-12-17', 23))).toBe('2026-12-07')
  })

  it('Friday to Sunday: this week', () => {
    expect(defaultCheckinWeek(at('2026-12-18', 0))).toBe('2026-12-14')
    expect(defaultCheckinWeek(at('2026-12-20', 23))).toBe('2026-12-14')
  })

  it('the Monday after a Sunday moves to the week just ended', () => {
    expect(defaultCheckinWeek(at('2026-12-21'))).toBe('2026-12-14')
  })
})

describe('parseWeekParam', () => {
  const now = at('2026-12-17')

  it('reads any date as its Monday', () => {
    expect(parseWeekParam('2026-12-10', now)).toBe('2026-12-07')
    expect(parseWeekParam('2026-01-05', now)).toBe('2026-01-05')
  })

  it('allows the current week, not a later one', () => {
    expect(parseWeekParam('2026-12-14', now)).toBe('2026-12-14')
    expect(parseWeekParam('2026-12-21', now)).toBe('2026-12-07')
  })

  it('falls back to the default for anything else', () => {
    expect(parseWeekParam(null, now)).toBe('2026-12-07')
    expect(parseWeekParam('garbage', now)).toBe('2026-12-07')
    expect(parseWeekParam('2026-13-01', now)).toBe('2026-12-07')
    expect(parseWeekParam('2026-02-30', now)).toBe('2026-12-07')
  })
})

describe('canGoToNextWeek', () => {
  it('stops at the current week', () => {
    const now = at('2026-12-17')
    expect(canGoToNextWeek('2026-12-07', now)).toBe(true)
    expect(canGoToNextWeek('2026-12-14', now)).toBe(false)
  })
})

describe('formatWeekRange', () => {
  it('names the Monday to Sunday', () => {
    expect(formatWeekRange('2026-12-07', 'es')).toBe('7–13 dic')
    // Intl may use thin spaces around the dash.
    expect(formatWeekRange('2026-12-07', 'en').replace(/\s/g, ' ')).toBe(
      'Dec 7 – 13',
    )
  })

  it('puts the given words between the dates', () => {
    expect(formatWeekRange('2026-12-07', 'es', ' al ')).toBe('7 al 13 dic')
    expect(formatWeekRange('2026-12-28', 'es', ' al ')).toBe(
      '28 dic 2026 al 3 ene 2027',
    )
  })

  it('always puts spaces around a word separator', () => {
    expect(formatWeekRange('2026-12-07', 'es', 'al')).toBe('7 al 13 dic')
    expect(formatWeekRange('2026-12-07', 'en', '–').replace(/\s/g, ' ')).toBe(
      'Dec 7 – 13',
    )
  })

  it('shows both months across a month or year change', () => {
    const label = formatWeekRange('2026-12-28', 'es')
    expect(label).toContain('dic')
    expect(label).toContain('ene')
  })
})
