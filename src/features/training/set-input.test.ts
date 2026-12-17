import { describe, expect, it } from 'vitest'

import {
  formatDecimal,
  parseNoteInput,
  parseRepsInput,
  parseSessionNote,
  parseWeightInput,
} from './set-input'

describe('parseRepsInput', () => {
  it('accepts whole and half reps, with a comma or a point', () => {
    expect(parseRepsInput('8')).toEqual({ ok: true, value: 8 })
    expect(parseRepsInput('11,5')).toEqual({ ok: true, value: 11.5 })
    expect(parseRepsInput(' 11.5 ')).toEqual({ ok: true, value: 11.5 })
    expect(parseRepsInput('0')).toEqual({ ok: true, value: 0 })
    expect(parseRepsInput('12,0')).toEqual({ ok: true, value: 12 })
  })

  it('reads an empty field as "no value"', () => {
    expect(parseRepsInput('')).toEqual({ ok: true, value: null })
    expect(parseRepsInput('   ')).toEqual({ ok: true, value: null })
  })

  it('refuses anything else', () => {
    for (const text of [
      '11,3',
      '-1',
      '1.234',
      'abc',
      '8 reps',
      '1000',
      '5,55',
    ]) {
      expect(parseRepsInput(text), text).toEqual({ ok: false })
    }
  })
})

describe('parseWeightInput', () => {
  it('accepts kilograms with up to 2 decimals', () => {
    expect(parseWeightInput('57,5')).toEqual({ ok: true, value: 57.5 })
    expect(parseWeightInput('22.25')).toEqual({ ok: true, value: 22.25 })
    expect(parseWeightInput('0')).toEqual({ ok: true, value: 0 })
    expect(parseWeightInput('')).toEqual({ ok: true, value: null })
  })

  it('refuses negative, too precise or too large values', () => {
    for (const text of ['-5', '57,555', '1.234', '10000', '4+15']) {
      expect(parseWeightInput(text), text).toEqual({ ok: false })
    }
  })
})

describe('parseNoteInput', () => {
  it('trims, and reads blank as no note', () => {
    expect(parseNoteInput('  + banda ')).toEqual({ ok: true, value: '+ banda' })
    expect(parseNoteInput('   ')).toEqual({ ok: true, value: null })
  })

  it('accepts 200 characters and refuses 201', () => {
    expect(parseNoteInput('x'.repeat(200))).toEqual({
      ok: true,
      value: 'x'.repeat(200),
    })
    expect(parseNoteInput('x'.repeat(201))).toEqual({ ok: false })
  })
})

describe('formatDecimal', () => {
  it('uses the language decimal separator, without grouping', () => {
    expect(formatDecimal(11.5, 'es')).toBe('11,5')
    expect(formatDecimal(57.25, 'en')).toBe('57.25')
    expect(formatDecimal(1200, 'es')).toBe('1200')
    expect(formatDecimal(null, 'es')).toBe('')
  })
})

describe('parseSessionNote', () => {
  it('trims, and reads blank as no note', () => {
    expect(parseSessionNote(' Bien ')).toEqual({ ok: true, value: 'Bien' })
    expect(parseSessionNote('')).toEqual({ ok: true, value: null })
  })
})
