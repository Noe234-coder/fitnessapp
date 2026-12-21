import { describe, expect, it } from 'vitest'

import {
  formatSleep,
  parseSleepInput,
  parseSteps,
  parseWeightKg,
} from './daily-input'

describe('parseWeightKg', () => {
  it('reads kg with up to 2 decimals, comma or point', () => {
    expect(parseWeightKg('80,5')).toEqual({ ok: true, value: 80.5 })
    expect(parseWeightKg(' 80.55 ')).toEqual({ ok: true, value: 80.55 })
    expect(parseWeightKg('999,99')).toEqual({ ok: true, value: 999.99 })
  })

  it('is null when blank', () => {
    expect(parseWeightKg('  ')).toEqual({ ok: true, value: null })
  })

  it('refuses 0, more decimals, more digits and text', () => {
    for (const text of ['0', '0,00', '80.555', '1000', '-80', 'abc', '8,0,5']) {
      expect(parseWeightKg(text)).toEqual({ ok: false })
    }
  })
})

describe('parseSteps', () => {
  it('reads a whole number, with or without thousands separators', () => {
    expect(parseSteps('9500')).toEqual({ ok: true, value: 9500 })
    expect(parseSteps('12.000')).toEqual({ ok: true, value: 12000 })
    expect(parseSteps('12,345')).toEqual({ ok: true, value: 12345 })
    expect(parseSteps('0')).toEqual({ ok: true, value: 0 })
    expect(parseSteps('')).toEqual({ ok: true, value: null })
  })

  it('refuses decimals, negatives and huge numbers', () => {
    for (const text of ['12.5', '-3', '100000000', '1.23', 'x']) {
      expect(parseSteps(text)).toEqual({ ok: false })
    }
  })
})

describe('parseSleepInput', () => {
  it('reads hours and minutes', () => {
    expect(parseSleepInput('7:30')).toEqual({ ok: true, value: 450 })
    expect(parseSleepInput('7:05')).toEqual({ ok: true, value: 425 })
    expect(parseSleepInput('7h30')).toEqual({ ok: true, value: 450 })
    expect(parseSleepInput('7 h 30 min')).toEqual({ ok: true, value: 450 })
    expect(parseSleepInput('7h')).toEqual({ ok: true, value: 420 })
    expect(parseSleepInput('7')).toEqual({ ok: true, value: 420 })
    expect(parseSleepInput('0:00')).toEqual({ ok: true, value: 0 })
    expect(parseSleepInput('24:00')).toEqual({ ok: true, value: 1440 })
    expect(parseSleepInput('')).toEqual({ ok: true, value: null })
  })

  it('refuses more than 24 hours, 60 minutes or more, and other text', () => {
    for (const text of ['24:01', '25', '7:60', '7:5', '7,5', '7.30', 'abc']) {
      expect(parseSleepInput(text)).toEqual({ ok: false })
    }
  })
})

describe('formatSleep', () => {
  it('shows h:mm', () => {
    expect(formatSleep(425)).toBe('7:05')
    expect(formatSleep(1440)).toBe('24:00')
    expect(formatSleep(0)).toBe('0:00')
    expect(formatSleep(null)).toBe('')
  })

  it('rounds an average to whole minutes', () => {
    expect(formatSleep(420.5)).toBe('7:01')
  })
})
