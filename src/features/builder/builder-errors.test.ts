import { describe, expect, it } from 'vitest'

import { BuilderError, builderErrorKey } from './builder-errors'

describe('builderErrorKey', () => {
  it('maps a foreign key violation (a delete blocked by logs) to hasLogs', () => {
    expect(
      builderErrorKey({
        code: '23503',
        message:
          'update or delete on table "training_days" violates foreign key constraint "training_sessions_training_day_id_athlete_id_fkey" on table "training_sessions"',
      }),
    ).toBe('builder.errors.hasLogs')
  })

  it('maps the one-warm-up index violation to oneWarmup', () => {
    expect(
      builderErrorKey({
        code: '23505',
        message:
          'duplicate key value violates unique constraint "training_days_one_warmup_per_mesocycle_idx"',
      }),
    ).toBe('builder.errors.oneWarmup')
  })

  it('maps any other unique violation to errors.unknown', () => {
    expect(
      builderErrorKey({
        code: '23505',
        message: 'duplicate key value violates unique constraint "x_pkey"',
      }),
    ).toBe('errors.unknown')
  })

  it('maps the codes raised by the builder functions', () => {
    expect(builderErrorKey({ code: 'P0001', message: 'not_found' })).toBe(
      'builder.errors.notFound',
    )
    expect(builderErrorKey({ code: 'P0001', message: 'invalid_request' })).toBe(
      'builder.errors.invalidRequest',
    )
    expect(builderErrorKey({ code: 'P0001', message: 'something_else' })).toBe(
      'errors.unknown',
    )
  })

  it('maps a request that never got an answer to errors.network', () => {
    expect(
      builderErrorKey({ code: '', message: 'TypeError: Failed to fetch' }),
    ).toBe('errors.network')
    expect(builderErrorKey(new TypeError('Load failed'))).toBe('errors.network')
  })

  it('maps anything else to errors.unknown', () => {
    expect(builderErrorKey({ code: '42501', message: 'denied' })).toBe(
      'errors.unknown',
    )
    expect(builderErrorKey({ code: '23514', message: 'check' })).toBe(
      'errors.unknown',
    )
    expect(builderErrorKey(null)).toBe('errors.unknown')
    expect(builderErrorKey('boom')).toBe('errors.unknown')
  })

  it('keeps the key of a BuilderError', () => {
    expect(builderErrorKey(new BuilderError('builder.errors.notFound'))).toBe(
      'builder.errors.notFound',
    )
  })
})
