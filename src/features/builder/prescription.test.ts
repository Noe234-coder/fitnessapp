import { describe, expect, it } from 'vitest'

import {
  currentProgramWeek,
  effectiveVersion,
  formatEffort,
  formatReps,
  parseReps,
  type EffortLabelKey,
} from './prescription'

describe('effectiveVersion', () => {
  const versions = [
    { id: 'w5', from_week: 5 },
    { id: 'w1', from_week: 1 },
    { id: 'w3', from_week: 3 },
  ]

  it('picks the version with the largest from_week ≤ week', () => {
    expect(effectiveVersion(versions, 1)?.id).toBe('w1')
    expect(effectiveVersion(versions, 2)?.id).toBe('w1')
    expect(effectiveVersion(versions, 3)?.id).toBe('w3')
    expect(effectiveVersion(versions, 4)?.id).toBe('w3')
    expect(effectiveVersion(versions, 5)?.id).toBe('w5')
    expect(effectiveVersion(versions, 20)?.id).toBe('w5')
  })

  it('returns null when no version starts at or before the week', () => {
    expect(effectiveVersion([{ from_week: 2 }], 1)).toBeNull()
    expect(effectiveVersion([], 1)).toBeNull()
  })
})

describe('parseReps', () => {
  it('parses a range written with a slash or a dash', () => {
    expect(parseReps('5/8')).toEqual({ min: 5, max: 8, perSide: false })
    expect(parseReps('5-8')).toEqual({ min: 5, max: 8, perSide: false })
    expect(parseReps('8-10')).toEqual({ min: 8, max: 10, perSide: false })
    expect(parseReps('8/10')).toEqual({ min: 8, max: 10, perSide: false })
    expect(parseReps('5–8')).toEqual({ min: 5, max: 8, perSide: false })
    expect(parseReps(' 5 / 8 ')).toEqual({ min: 5, max: 8, perSide: false })
  })

  it('parses a single number as min = max', () => {
    expect(parseReps('20')).toEqual({ min: 20, max: 20, perSide: false })
  })

  it('accepts an equal range', () => {
    expect(parseReps('8/8')).toEqual({ min: 8, max: 8, perSide: false })
  })

  it('reads "x lado" and "por lado" as per side', () => {
    expect(parseReps('8/10 x lado')).toEqual({ min: 8, max: 10, perSide: true })
    expect(parseReps('8/10 por lado')).toEqual({
      min: 8,
      max: 10,
      perSide: true,
    })
    expect(parseReps('12 X LADO')).toEqual({ min: 12, max: 12, perSide: true })
    expect(parseReps('8/10xlado')).toEqual({ min: 8, max: 10, perSide: true })
  })

  it('rejects a range whose minimum is above its maximum', () => {
    expect(parseReps('10/8')).toBeNull()
    expect(parseReps('10-8 x lado')).toBeNull()
  })

  it('rejects zero, blanks and text', () => {
    expect(parseReps('0')).toBeNull()
    expect(parseReps('0/5')).toBeNull()
    expect(parseReps('')).toBeNull()
    expect(parseReps('   ')).toBeNull()
    expect(parseReps('abc')).toBeNull()
    expect(parseReps('x lado')).toBeNull()
    expect(parseReps('5/')).toBeNull()
    expect(parseReps('5/8/10')).toBeNull()
    expect(parseReps('5.5')).toBeNull()
    expect(parseReps('-5')).toBeNull()
  })

  it('rejects numbers too large to be a rep target', () => {
    expect(parseReps('1000')).toBeNull()
    expect(parseReps('999')).toEqual({ min: 999, max: 999, perSide: false })
  })
})

describe('formatReps', () => {
  const set = (min: number, max: number, perSide = false) => ({
    target_reps_min: min,
    target_reps_max: max,
    is_per_side: perSide,
  })

  it('formats a range with an en dash', () => {
    expect(formatReps(set(5, 8), 'x lado')).toBe('5–8')
  })

  it('formats an exact number once', () => {
    expect(formatReps(set(20, 20), 'x lado')).toBe('20')
  })

  it('adds the per-side label', () => {
    expect(formatReps(set(8, 10, true), 'x lado')).toBe('8–10 x lado')
    expect(formatReps(set(12, 12, true), 'per side')).toBe('12 per side')
  })
})

describe('formatEffort', () => {
  const labels: Record<EffortLabelKey, string> = {
    'builder.effort.rir': 'RIR',
    'builder.effort.failure': 'Fallo',
    'builder.technique.myo_reps': 'myo-reps',
    'builder.technique.rest_pause': 'rest-pause',
    'builder.technique.drop_set': 'drop set',
    'builder.technique.partials': 'parciales',
  }
  const t = (key: EffortLabelKey) => labels[key]
  const set = (
    target_effort: string | null,
    target_rir_min: number | null = null,
    target_rir_max: number | null = null,
    technique: string | null = null,
  ) => ({ target_effort, target_rir_min, target_rir_max, technique })

  it('formats an RIR range', () => {
    expect(formatEffort(set('rir', 0, 1), t)).toBe('RIR 0–1')
    expect(formatEffort(set('rir', 1, 2), t)).toBe('RIR 1–2')
  })

  it('formats an exact RIR once', () => {
    expect(formatEffort(set('rir', 2, 2), t)).toBe('RIR 2')
  })

  it('formats failure', () => {
    expect(formatEffort(set('failure'), t)).toBe('Fallo')
  })

  it('adds the technique after the effort', () => {
    expect(formatEffort(set('failure', null, null, 'partials'), t)).toBe(
      'Fallo + parciales',
    )
    expect(formatEffort(set('rir', 0, 1, 'myo_reps'), t)).toBe(
      'RIR 0–1 + myo-reps',
    )
  })

  it('is empty without an effort (warm-up sets)', () => {
    expect(formatEffort(set(null), t)).toBe('')
  })
})

describe('currentProgramWeek', () => {
  // Monday 2026-12-07 starts week 1.
  const startsOn = '2026-12-07'

  it('is week 1 on the start date and the six days after it', () => {
    expect(currentProgramWeek(startsOn, new Date(2026, 11, 7))).toBe(1)
    expect(currentProgramWeek(startsOn, new Date(2026, 11, 13, 23, 59))).toBe(1)
  })

  it('moves to the next week every Monday', () => {
    expect(currentProgramWeek(startsOn, new Date(2026, 11, 14, 0, 1))).toBe(2)
    expect(currentProgramWeek(startsOn, new Date(2026, 11, 17, 12))).toBe(2)
    expect(currentProgramWeek(startsOn, new Date(2026, 11, 21))).toBe(3)
  })

  it('uses local dates, also across a month and a year', () => {
    expect(currentProgramWeek(startsOn, new Date(2027, 0, 4))).toBe(5)
    // Late at night locally: the local date counts, not the UTC one.
    expect(currentProgramWeek(startsOn, new Date(2026, 11, 13, 23, 30))).toBe(1)
  })

  it('counts across a daylight saving change', () => {
    // Monday 2027-03-22 → Monday 2027-04-05 spans the March change in Europe.
    expect(currentProgramWeek('2027-03-22', new Date(2027, 3, 5))).toBe(3)
    expect(currentProgramWeek('2027-03-22', new Date(2027, 3, 4, 23))).toBe(2)
  })

  it('is week 1 before the block starts', () => {
    expect(currentProgramWeek(startsOn, new Date(2026, 11, 1))).toBe(1)
    expect(currentProgramWeek(startsOn, new Date(2025, 0, 1))).toBe(1)
  })
})
