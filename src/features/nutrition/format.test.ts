import { describe, expect, it } from 'vitest'

import { roundTo } from './decimal'
import { formatFactor, formatGrams, formatKcal, formatSigned } from './format'

describe('formatGrams', () => {
  it('rounds to one decimal, with the locale separator', () => {
    expect(formatGrams(25.84, 'es')).toBe('25,8')
    expect(formatGrams(25.84, 'en')).toBe('25.8')
    expect(formatGrams(120, 'es')).toBe('120')
  })
})

describe('formatKcal', () => {
  it('rounds to a whole number', () => {
    expect(formatKcal(494.6, 'es')).toBe('495')
  })
})

describe('formatSigned', () => {
  it('shows a sign on non-zero differences, with a real minus sign', () => {
    expect(formatSigned(-4, 'es')).toBe('−4')
    expect(formatSigned(2.25, 'es')).toBe('+2,3')
    expect(formatSigned(0, 'es')).toBe('0')
  })

  it('shows 0 for a difference that rounds to zero', () => {
    expect(formatSigned(-0.04, 'es')).toBe('0')
    expect(formatSigned(-0.4, 'es', 0)).toBe('0')
  })
})

describe('formatFactor', () => {
  it('shows a single factor', () => {
    expect(formatFactor(1.5, null, 'es')).toBe('×1,5')
    expect(formatFactor(1.5, null, 'en')).toBe('×1.5')
    expect(formatFactor(1.25, null, 'es')).toBe('×1,25')
  })

  it('shows a range, or one value when both ends are equal', () => {
    expect(formatFactor(1.2, 1.3, 'es')).toBe('×1,2–1,3')
    expect(formatFactor(1.2, 1.2, 'es')).toBe('×1,2')
  })
})

describe('formatGrams and saved targets', () => {
  it('shows a computed value the way its saved copy (two decimals) shows', () => {
    for (const value of [13.046, 13.05, 12.95 + 0.1, 0.3 * 1.5, 7.349]) {
      expect(formatGrams(value, 'es')).toBe(
        formatGrams(roundTo(value, 2), 'es'),
      )
    }
    expect(formatGrams(12.95 + 0.1, 'es')).toBe('13,1')
    expect(formatGrams(0.3 * 1.5, 'es')).toBe('0,5')
  })

  it('rounds signed differences the same way', () => {
    expect(formatSigned(-(12.95 + 0.1), 'es')).toBe('−13,1')
  })
})
