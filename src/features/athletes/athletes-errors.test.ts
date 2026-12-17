import { describe, expect, it } from 'vitest'

import {
  activateErrorKey,
  AthletesError,
  athletesErrorKey,
} from './athletes-errors'

describe('athletesErrorKey', () => {
  it('maps the codes the SQL functions raise', () => {
    expect(athletesErrorKey({ code: 'P0001', message: 'not_found' })).toBe(
      'athletes.errors.notFound',
    )
    expect(
      athletesErrorKey({ code: 'P0001', message: 'invalid_request' }),
    ).toBe('athletes.errors.invalidRequest')
  })

  it('maps an RLS refusal to forbidden', () => {
    expect(
      athletesErrorKey({
        code: '42501',
        message: 'new row violates row-level security policy',
      }),
    ).toBe('athletes.errors.forbidden')
  })

  it('maps a request that never got an answer to errors.network', () => {
    expect(
      athletesErrorKey({ code: '', message: 'TypeError: Failed to fetch' }),
    ).toBe('errors.network')
    expect(athletesErrorKey(new TypeError('Load failed'))).toBe(
      'errors.network',
    )
  })

  it('maps anything else to errors.unknown', () => {
    expect(athletesErrorKey({ code: '23505', message: 'duplicate' })).toBe(
      'errors.unknown',
    )
    expect(athletesErrorKey({ code: 'P0001', message: 'other' })).toBe(
      'errors.unknown',
    )
    expect(athletesErrorKey(null)).toBe('errors.unknown')
    expect(athletesErrorKey('boom')).toBe('errors.unknown')
  })

  it('keeps the key of an AthletesError', () => {
    expect(athletesErrorKey(new AthletesError('errors.network'))).toBe(
      'errors.network',
    )
  })
})

describe('activateErrorKey', () => {
  it('maps the one-active-per-athlete violation to otherActive', () => {
    expect(
      activateErrorKey({
        code: '23505',
        message:
          'duplicate key value violates unique constraint "mesocycles_one_active_per_athlete_idx"',
      }),
    ).toBe('athletes.errors.otherActive')
  })

  it('maps everything else like athletesErrorKey', () => {
    expect(activateErrorKey({ code: 'P0001', message: 'not_found' })).toBe(
      'athletes.errors.notFound',
    )
    expect(
      activateErrorKey({ code: 'P0001', message: 'invalid_request' }),
    ).toBe('athletes.errors.invalidRequest')
    expect(activateErrorKey({ code: '42501', message: 'denied' })).toBe(
      'athletes.errors.forbidden',
    )
    expect(activateErrorKey(new AthletesError('errors.network'))).toBe(
      'errors.network',
    )
  })
})
