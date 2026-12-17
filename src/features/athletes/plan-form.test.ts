import { describe, expect, it } from 'vitest'

import { PLAN_NAME_MAX_LENGTH, parsePlanForm } from './plan-form'

const valid = {
  sourceId: 'source-1',
  name: '  Bloque 2  ',
  startsOn: '2026-12-28',
}

describe('parsePlanForm', () => {
  it('returns the trimmed values', () => {
    expect(parsePlanForm(valid)).toEqual({
      values: {
        sourceId: 'source-1',
        name: 'Bloque 2',
        startsOn: '2026-12-28',
      },
    })
  })

  it('requires a source (the template)', () => {
    expect(parsePlanForm({ ...valid, sourceId: '' })).toEqual({
      errors: { sourceId: 'required', name: null, startsOn: null },
    })
  })

  it('requires a name of at most the maximum length', () => {
    expect(parsePlanForm({ ...valid, name: '   ' })).toEqual({
      errors: { sourceId: null, name: 'required', startsOn: null },
    })
    expect(
      parsePlanForm({ ...valid, name: 'a'.repeat(PLAN_NAME_MAX_LENGTH + 1) }),
    ).toEqual({
      errors: { sourceId: null, name: 'tooLong', startsOn: null },
    })
    expect(
      parsePlanForm({ ...valid, name: 'a'.repeat(PLAN_NAME_MAX_LENGTH) }),
    ).toHaveProperty('values')
  })

  it('requires a start date on a Monday', () => {
    expect(parsePlanForm({ ...valid, startsOn: '' })).toEqual({
      errors: { sourceId: null, name: null, startsOn: 'required' },
    })
    expect(parsePlanForm({ ...valid, startsOn: '2026-12-23' })).toEqual({
      errors: { sourceId: null, name: null, startsOn: 'notMonday' },
    })
  })

  it('reports every invalid field at once', () => {
    expect(
      parsePlanForm({ sourceId: '', name: '', startsOn: '2026-12-20' }),
    ).toEqual({
      errors: { sourceId: 'required', name: 'required', startsOn: 'notMonday' },
    })
  })
})
