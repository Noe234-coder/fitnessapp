import { describe, expect, it } from 'vitest'

import {
  EMPTY_MEASUREMENTS,
  MEASUREMENT_SITES,
  formatCm,
  measurementPatch,
  parseCm,
  parseDateParam,
  remainingEdits,
  withChanges,
  type MeasurementValues,
} from './measurements'

const values = (fields: Partial<MeasurementValues>): MeasurementValues => ({
  ...EMPTY_MEASUREMENTS,
  ...fields,
})

describe('the sites', () => {
  it('are the twelve MEDIDAS columns', () => {
    expect(MEASUREMENT_SITES).toEqual([
      'chest_cm',
      'biceps_left_cm',
      'biceps_right_cm',
      'upper_abdomen_cm',
      'navel_cm',
      'hip_cm',
      'glute_cm',
      'quad_left_cm',
      'quad_right_cm',
      'calf_left_cm',
      'calf_right_cm',
      'neck_cm',
    ])
  })
})

describe('parseCm', () => {
  it('accepts a Spanish comma or a point, one decimal', () => {
    expect(parseCm('85,5', 'es')).toEqual({ ok: true, value: 85.5 })
    expect(parseCm(' 85.5 ', 'es')).toEqual({ ok: true, value: 85.5 })
    expect(parseCm('38', 'en')).toEqual({ ok: true, value: 38 })
    expect(parseCm('38,26', 'es')).toEqual({ ok: true, value: 38.3 })
  })

  it('an empty field is null', () => {
    expect(parseCm('', 'es')).toEqual({ ok: true, value: null })
    expect(parseCm('  ', 'es')).toEqual({ ok: true, value: null })
  })

  it('refuses zero, negatives, text, thousands points and too big', () => {
    for (const text of ['0', '0,0', '0,04', '-3', 'abc', '10000', '1,2,3']) {
      expect(parseCm(text, 'es')).toEqual({ ok: false })
    }
    expect(parseCm('1.000', 'es')).toEqual({ ok: false })
    expect(parseCm('9999,9', 'es')).toEqual({ ok: true, value: 9999.9 })
  })
})

describe('formatCm', () => {
  it('writes the decimal the locale way', () => {
    expect(formatCm(85.5, 'es')).toBe('85,5')
    expect(formatCm(85.5, 'en')).toBe('85.5')
    expect(formatCm(85, 'es')).toBe('85')
    expect(formatCm(null, 'es')).toBe('')
  })
})

describe('measurementPatch', () => {
  it('a new date: the filled fields', () => {
    expect(
      measurementPatch(
        null,
        { chest_cm: '100', neck_cm: '38,5', hip_cm: '' },
        'es',
      ),
    ).toEqual({ ok: true, patch: { chest_cm: 100, neck_cm: 38.5 } })
  })

  it('a saved date: the changed fields only, a cleared one as null', () => {
    const row = values({ chest_cm: 100, neck_cm: 38, navel_cm: 85 })
    expect(
      measurementPatch(
        row,
        { chest_cm: '100,0', neck_cm: '', navel_cm: '84' },
        'es',
      ),
    ).toEqual({ ok: true, patch: { neck_cm: null, navel_cm: 84 } })
  })

  it('names the invalid fields', () => {
    expect(
      measurementPatch(
        null,
        { chest_cm: '0', neck_cm: 'x', hip_cm: '90' },
        'es',
      ),
    ).toEqual({ ok: false, invalid: ['chest_cm', 'neck_cm'] })
  })

  it('refuses a save that leaves every field empty', () => {
    expect(measurementPatch(null, {}, 'es')).toEqual({ ok: false, empty: true })
    expect(measurementPatch(null, { chest_cm: ' ' }, 'es')).toEqual({
      ok: false,
      empty: true,
    })
    expect(
      measurementPatch(values({ chest_cm: 100 }), { chest_cm: '' }, 'es'),
    ).toEqual({ ok: false, empty: true })
  })
})

describe('withChanges', () => {
  it('newest first, each site compared with the last earlier value', () => {
    const rows = [
      { measured_on: '2026-11-02', ...values({ chest_cm: 100, neck_cm: 38 }) },
      { measured_on: '2026-12-07', ...values({ chest_cm: 101.5 }) },
      { measured_on: '2026-11-16', ...values({ neck_cm: 37.5 }) },
    ]
    const result = withChanges(rows)
    expect(result.map((row) => row.measured_on)).toEqual([
      '2026-12-07',
      '2026-11-16',
      '2026-11-02',
    ])
    expect(result[0]?.changes.chest_cm).toBe(1.5)
    expect(result[0]?.changes.neck_cm).toBeNull()
    expect(result[1]?.changes.neck_cm).toBe(-0.5)
    expect(result[2]?.changes.chest_cm).toBeNull()
  })
})

describe('parseDateParam', () => {
  it('a real date up to today, otherwise today', () => {
    expect(parseDateParam('2026-12-01', '2026-12-18')).toBe('2026-12-01')
    expect(parseDateParam('2026-12-18', '2026-12-18')).toBe('2026-12-18')
    expect(parseDateParam('2026-12-19', '2026-12-18')).toBe('2026-12-18')
    expect(parseDateParam('2026-02-30', '2026-12-18')).toBe('2026-12-18')
    expect(parseDateParam(null, '2026-12-18')).toBe('2026-12-18')
  })
})

describe('remainingEdits', () => {
  it('drops the fields saved with the values saved; keeps newer typing', () => {
    expect(
      remainingEdits(
        { chest_cm: '100', neck_cm: '38,5', navel_cm: '8' },
        { chest_cm: '100', neck_cm: '38' },
      ),
    ).toEqual({ neck_cm: '38,5', navel_cm: '8' })
  })

  it('null when nothing is left', () => {
    expect(remainingEdits({ chest_cm: '100' }, { chest_cm: '100' })).toBeNull()
    expect(remainingEdits(null, { chest_cm: '100' })).toBeNull()
  })
})
