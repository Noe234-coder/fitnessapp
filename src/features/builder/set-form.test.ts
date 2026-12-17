import { describe, expect, it } from 'vitest'

import {
  defaultSet,
  rowsFromSets,
  setFormSchema,
  type SetRowValues,
} from './set-form'

const row = (values: Partial<SetRowValues> = {}): SetRowValues => ({
  reps: '8/12',
  perSide: false,
  effort: 'rir',
  rirMin: '1',
  rirMax: '2',
  technique: 'none',
  notes: '',
  ...values,
})

function parse(rows: SetRowValues[], isWarmup = false, onlyThisWeek = false) {
  return setFormSchema(isWarmup).safeParse({ sets: rows, onlyThisWeek })
}

function issues(rows: SetRowValues[], isWarmup = false) {
  const result = parse(rows, isWarmup)
  if (result.success) return []
  return result.error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }))
}

describe('setFormSchema', () => {
  it('turns the rows into the sets save_prescription expects', () => {
    const result = parse(
      [
        row(),
        row({
          reps: '8/10 x lado',
          effort: 'failure',
          technique: 'partials',
          notes: '  pausa arriba ',
        }),
      ],
      false,
      true,
    )
    expect(result.success).toBe(true)
    expect(result.data).toEqual({
      onlyThisWeek: true,
      sets: [
        {
          target_reps_min: 8,
          target_reps_max: 12,
          is_per_side: false,
          target_effort: 'rir',
          target_rir_min: 1,
          target_rir_max: 2,
          technique: null,
          notes: null,
        },
        {
          target_reps_min: 8,
          target_reps_max: 10,
          is_per_side: true,
          target_effort: 'failure',
          target_rir_min: null,
          target_rir_max: null,
          technique: 'partials',
          notes: 'pausa arriba',
        },
      ],
    })
  })

  it('rejects a rep range with the minimum above the maximum', () => {
    expect(issues([row({ reps: '10/8' })])).toEqual([
      { path: 'sets.0.reps', message: 'builder.setEditor.errors.reps' },
    ])
  })

  it('rejects blank or unreadable reps', () => {
    expect(issues([row(), row({ reps: '' })])).toEqual([
      { path: 'sets.1.reps', message: 'builder.setEditor.errors.reps' },
    ])
    expect(issues([row({ reps: 'muchas' })])).toHaveLength(1)
  })

  it('keeps the per-side checkbox even when the text does not say it', () => {
    expect(parse([row({ perSide: true })]).data?.sets[0]?.is_per_side).toBe(
      true,
    )
  })

  it('validates the RIR range only when the effort is RIR', () => {
    expect(issues([row({ rirMin: '2', rirMax: '1' })])).toEqual([
      { path: 'sets.0.rirMax', message: 'builder.setEditor.errors.rirOrder' },
    ])
    expect(issues([row({ rirMin: '', rirMax: 'x' })])).toEqual([
      { path: 'sets.0.rirMin', message: 'builder.setEditor.errors.rir' },
      { path: 'sets.0.rirMax', message: 'builder.setEditor.errors.rir' },
    ])
    expect(issues([row({ rirMin: '11', rirMax: '12' })])).toHaveLength(2)
    expect(
      issues([row({ effort: 'failure', rirMin: 'x', rirMax: '' })]),
    ).toEqual([])
  })

  it('drops the technique when there is no effort', () => {
    const result = parse([row({ effort: 'none', technique: 'drop_set' })])
    expect(result.data?.sets[0]).toMatchObject({
      target_effort: null,
      target_rir_min: null,
      target_rir_max: null,
      technique: null,
    })
  })

  it('forces no effort and no technique on a warm-up day', () => {
    const result = parse(
      [row({ effort: 'rir', rirMin: 'x', technique: 'myo_reps' })],
      true,
    )
    expect(result.success).toBe(true)
    expect(result.data?.sets[0]).toMatchObject({
      target_effort: null,
      target_rir_min: null,
      target_rir_max: null,
      technique: null,
    })
  })

  it('needs at least one set', () => {
    expect(parse([]).success).toBe(false)
  })
})

describe('rowsFromSets', () => {
  it('turns stored sets back into rows, ordered by set number', () => {
    expect(
      rowsFromSets(
        [
          {
            set_number: 2,
            target_reps_min: 20,
            target_reps_max: 20,
            is_per_side: true,
            target_effort: 'failure',
            target_rir_min: null,
            target_rir_max: null,
            technique: 'rest_pause',
            notes: 'lento',
          },
          {
            set_number: 1,
            target_reps_min: 5,
            target_reps_max: 8,
            is_per_side: false,
            target_effort: 'rir',
            target_rir_min: 0,
            target_rir_max: 1,
            technique: null,
            notes: null,
          },
        ],
        false,
      ),
    ).toEqual([
      row({ reps: '5/8', rirMin: '0', rirMax: '1' }),
      row({
        reps: '20',
        perSide: true,
        effort: 'failure',
        rirMin: '',
        rirMax: '',
        technique: 'rest_pause',
        notes: 'lento',
      }),
    ])
  })

  it('starts from one default set when there are none', () => {
    expect(rowsFromSets([], false)).toEqual([row()])
    expect(rowsFromSets([], true)).toEqual([
      row({ effort: 'none', rirMin: '', rirMax: '' }),
    ])
  })

  it('round-trips through the schema', () => {
    const sets = [defaultSet(false), defaultSet(true)]
    const rows = rowsFromSets(
      sets.map((set, index) => ({ ...set, set_number: index + 1 })),
      false,
    )
    expect(parse(rows).data?.sets).toEqual(sets)
  })
})

describe('defaultSet', () => {
  it('is reps 8–12 at RIR 1–2, without an effort on a warm-up day', () => {
    expect(defaultSet(false)).toEqual({
      target_reps_min: 8,
      target_reps_max: 12,
      is_per_side: false,
      target_effort: 'rir',
      target_rir_min: 1,
      target_rir_max: 2,
      technique: null,
      notes: null,
    })
    expect(defaultSet(true)).toMatchObject({
      target_effort: null,
      target_rir_min: null,
      target_rir_max: null,
    })
  })
})
