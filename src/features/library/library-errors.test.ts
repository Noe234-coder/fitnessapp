import { describe, expect, it } from 'vitest'

import { LibraryError, libraryErrorKey } from './library-errors'

describe('libraryErrorKey', () => {
  it('maps a unique violation (the active-name index) to duplicateName', () => {
    expect(
      libraryErrorKey({
        code: '23505',
        message:
          'duplicate key value violates unique constraint "exercises_trainer_id_name_active_idx"',
      }),
    ).toBe('library.errors.duplicateName')
  })

  it('maps a request that never got an answer to errors.network', () => {
    expect(
      libraryErrorKey({ code: '', message: 'TypeError: Failed to fetch' }),
    ).toBe('errors.network')
    expect(libraryErrorKey(new TypeError('Load failed'))).toBe('errors.network')
  })

  it('maps anything else to errors.unknown', () => {
    expect(libraryErrorKey({ code: '42501', message: 'denied' })).toBe(
      'errors.unknown',
    )
    expect(libraryErrorKey({ code: '23503', message: 'fk' })).toBe(
      'errors.unknown',
    )
    expect(libraryErrorKey(null)).toBe('errors.unknown')
    expect(libraryErrorKey('boom')).toBe('errors.unknown')
  })

  it('keeps the key of a LibraryError', () => {
    expect(libraryErrorKey(new LibraryError('errors.network'))).toBe(
      'errors.network',
    )
    expect(
      libraryErrorKey(new LibraryError('library.errors.duplicateName')),
    ).toBe('library.errors.duplicateName')
  })
})
