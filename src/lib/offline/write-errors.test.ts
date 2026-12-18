import { describe, expect, it } from 'vitest'

import { classifyWriteError, NoRowWrittenError } from './write-errors'

describe('classifyWriteError', () => {
  it('retries what the network or the server caused', () => {
    expect(classifyWriteError(new TypeError('Failed to fetch'))).toEqual({
      retry: true,
      reason: 'network',
    })
    expect(classifyWriteError({ status: 0, code: '', message: 'x' })).toEqual({
      retry: true,
      reason: 'network',
    })
    expect(classifyWriteError({ status: 503, code: '' })).toEqual({
      retry: true,
      reason: 'server',
    })
    expect(classifyWriteError({ status: 500, code: 'XX000' })).toEqual({
      retry: true,
      reason: 'server',
    })
  })

  it('retries a timeout (408) and rate limiting (429)', () => {
    expect(classifyWriteError({ status: 408, code: '' })).toEqual({
      retry: true,
      reason: 'server',
    })
    expect(classifyWriteError({ status: 429, code: '' })).toEqual({
      retry: true,
      reason: 'server',
    })
  })

  it('retries an aborted request (status 0 after a timeout)', () => {
    expect(
      classifyWriteError({ status: 0, code: '', message: 'AbortError' }),
    ).toEqual({ retry: true, reason: 'network' })
    // What postgrest-js answers when AbortSignal.timeout() fires (send.ts):
    // status 0, whatever the code, is never a constraint error.
    expect(
      classifyWriteError({
        status: 0,
        code: '23',
        message: 'TimeoutError: signal timed out',
      }),
    ).toEqual({ retry: true, reason: 'network' })
    expect(
      classifyWriteError(new DOMException('timeout', 'TimeoutError')),
    ).toEqual({
      retry: true,
      reason: 'network',
    })
  })

  it('retries a 401: an expired token while the refresh runs', () => {
    expect(classifyWriteError({ status: 401, code: 'PGRST301' })).toEqual({
      retry: true,
      reason: 'auth',
    })
  })

  it('fails what RLS refused', () => {
    expect(classifyWriteError({ status: 403, code: '42501' })).toEqual({
      retry: false,
      reason: 'rls',
    })
  })

  it('fails constraint errors', () => {
    expect(classifyWriteError({ status: 409, code: '23505' })).toEqual({
      retry: false,
      reason: 'constraint',
    })
    expect(classifyWriteError({ status: 400, code: '23514' })).toEqual({
      retry: false,
      reason: 'constraint',
    })
    expect(classifyWriteError({ status: 409, code: '23503' })).toEqual({
      retry: false,
      reason: 'constraint',
    })
  })

  it('fails other 4xx', () => {
    expect(classifyWriteError({ status: 400, code: 'PGRST204' })).toEqual({
      retry: false,
      reason: 'rejected',
    })
    expect(classifyWriteError({ status: 404, code: '42P01' })).toEqual({
      retry: false,
      reason: 'rejected',
    })
  })

  it('fails a write that touched no row', () => {
    expect(classifyWriteError(new NoRowWrittenError())).toEqual({
      retry: false,
      reason: 'no_row',
    })
  })
})
