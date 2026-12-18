import { describe, expect, it } from 'vitest'

import {
  cleanFloat,
  isThousandsGrouping,
  parseDecimal,
  roundTo,
} from './decimal'

describe('parseDecimal', () => {
  it('reads a decimal comma or a decimal point', () => {
    expect(parseDecimal('12,5')).toBe(12.5)
    expect(parseDecimal('12.5')).toBe(12.5)
  })

  it('reads whole numbers and trims', () => {
    expect(parseDecimal(' 7 ')).toBe(7)
    expect(parseDecimal('0')).toBe(0)
  })

  it('rejects blanks, text, signs and several separators', () => {
    for (const text of [
      '',
      '  ',
      'abc',
      '-1',
      '+1',
      '1,2,3',
      '1.2.3',
      '12,',
      ',5',
      '1e3',
    ]) {
      expect(parseDecimal(text), text).toBeNull()
    }
  })
})

describe('roundTo', () => {
  it('rounds halves away from zero on the decimal written, not the binary float', () => {
    expect(roundTo(1.005, 2)).toBe(1.01)
    expect(roundTo(-1.005, 2)).toBe(-1.01)
    expect(roundTo(13.046, 2)).toBe(13.05)
    expect(roundTo(2.5, 0)).toBe(3)
  })

  it('handles tiny values and never returns minus zero', () => {
    expect(roundTo(1e-7, 6)).toBe(0)
    expect(Object.is(roundTo(-0.001, 1), 0)).toBe(true)
  })
})

describe('cleanFloat', () => {
  it('drops binary float noise', () => {
    expect(cleanFloat(0.3 * 1.5)).toBe(0.45)
    expect(cleanFloat(12.95 + 0.1)).toBe(13.05)
    expect(cleanFloat(25.84)).toBe(25.84)
  })
})

describe('isThousandsGrouping', () => {
  it('spots Spanish thousands separators ("1.000" is a thousand in es)', () => {
    for (const text of ['1.000', '12.500', ' 1.000.000 ', '100.000']) {
      expect(isThousandsGrouping(text, 'es'), text).toBe(true)
    }
  })

  it('leaves decimals alone, and every number in English', () => {
    for (const text of ['1.5', '1,000', '1.0000', '1000', '12,500']) {
      expect(isThousandsGrouping(text, 'es'), text).toBe(false)
    }
    expect(isThousandsGrouping('1.000', 'en')).toBe(false)
  })
})
