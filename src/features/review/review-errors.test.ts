import { describe, expect, it } from 'vitest'

import { ReviewError, reviewErrorKey } from './review-errors'

describe('reviewErrorKey', () => {
  it('keeps the key of a ReviewError', () => {
    expect(reviewErrorKey(new ReviewError('review.errors.notSaved'))).toBe(
      'review.errors.notSaved',
    )
  })

  it('maps the codes mark_checkin_reviewed() raises', () => {
    expect(reviewErrorKey({ code: 'P0001', message: 'checkin_changed' })).toBe(
      'review.errors.checkinChanged',
    )
    expect(reviewErrorKey({ code: 'P0001', message: 'not_found' })).toBe(
      'review.errors.notSaved',
    )
  })

  it('maps an RLS refusal to forbidden', () => {
    expect(
      reviewErrorKey({ code: '42501', message: 'row-level security' }),
    ).toBe('review.errors.forbidden')
  })

  it('maps a check violation to invalid', () => {
    expect(reviewErrorKey({ code: '23514', message: 'check' })).toBe(
      'review.errors.invalid',
    )
  })

  it('maps no answer to errors.network, anything else to errors.unknown', () => {
    expect(
      reviewErrorKey({ code: '', message: 'TypeError: Failed to fetch' }),
    ).toBe('errors.network')
    expect(reviewErrorKey({ code: 'XX000', message: 'boom' })).toBe(
      'errors.unknown',
    )
  })
})
