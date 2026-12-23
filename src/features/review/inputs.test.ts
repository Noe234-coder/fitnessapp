import { describe, expect, it } from 'vitest'

import {
  formatSleep,
  parseBodyWeight,
  parseCentimetres,
  parseHeight,
  parseSleep,
  parseSteps,
  parseStress,
} from './inputs'

describe('correction inputs', () => {
  it('reads an empty field as null (clearing a value)', () => {
    for (const parse of [
      parseBodyWeight,
      parseSteps,
      parseSleep,
      parseStress,
      parseCentimetres,
      parseHeight,
    ]) {
      expect(parse('  ')).toEqual({ ok: true, value: null })
    }
  })

  it('reads a body weight above 0 with up to 2 decimals', () => {
    expect(parseBodyWeight('81,35')).toEqual({ ok: true, value: 81.35 })
    expect(parseBodyWeight('81.3')).toEqual({ ok: true, value: 81.3 })
    expect(parseBodyWeight('0')).toEqual({ ok: false })
    expect(parseBodyWeight('81,355')).toEqual({ ok: false })
    expect(parseBodyWeight('1000')).toEqual({ ok: false })
  })

  it('reads steps as a whole number', () => {
    expect(parseSteps('12000')).toEqual({ ok: true, value: 12000 })
    expect(parseSteps('0')).toEqual({ ok: true, value: 0 })
    expect(parseSteps('12.000')).toEqual({ ok: false })
    expect(parseSteps('-1')).toEqual({ ok: false })
  })

  it('reads sleep as h:mm, 7h30 or minutes, up to 24 h', () => {
    expect(parseSleep('7:30')).toEqual({ ok: true, value: 450 })
    expect(parseSleep('7h30')).toEqual({ ok: true, value: 450 })
    expect(parseSleep('7h')).toEqual({ ok: true, value: 420 })
    expect(parseSleep('450')).toEqual({ ok: true, value: 450 })
    expect(parseSleep('24:00')).toEqual({ ok: true, value: 1440 })
    expect(parseSleep('24:01')).toEqual({ ok: false })
    expect(parseSleep('7:75')).toEqual({ ok: false })
    expect(parseSleep('siete')).toEqual({ ok: false })
  })

  it('formats sleep as h:mm', () => {
    expect(formatSleep(450)).toBe('7:30')
    expect(formatSleep(425)).toBe('7:05')
    expect(formatSleep(null)).toBe('')
  })

  it('reads stress from 0 to 10', () => {
    expect(parseStress('0')).toEqual({ ok: true, value: 0 })
    expect(parseStress('10')).toEqual({ ok: true, value: 10 })
    expect(parseStress('11')).toEqual({ ok: false })
    expect(parseStress('5,5')).toEqual({ ok: false })
  })

  it('reads centimetres above 0 with 1 decimal', () => {
    expect(parseCentimetres('38,5')).toEqual({ ok: true, value: 38.5 })
    expect(parseCentimetres('0')).toEqual({ ok: false })
    expect(parseCentimetres('38,55')).toEqual({ ok: false })
    expect(parseCentimetres('10000')).toEqual({ ok: false })
  })

  it('reads a height in cm above 0, below 1000', () => {
    expect(parseHeight('178')).toEqual({ ok: true, value: 178 })
    expect(parseHeight('178,5')).toEqual({ ok: true, value: 178.5 })
    expect(parseHeight('1000')).toEqual({ ok: false })
  })
})
