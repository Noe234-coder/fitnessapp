import { describe, expect, it } from 'vitest'

import { parseDecimal } from './decimal'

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
