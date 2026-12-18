import { describe, expect, it } from 'vitest'

import { queryView } from './query-view'

describe('queryView', () => {
  it('shows data whenever there is some, even offline or after an error', () => {
    expect(queryView({ data: [], fetchStatus: 'paused', isError: false })).toBe(
      'ready',
    )
    expect(queryView({ data: [], fetchStatus: 'idle', isError: true })).toBe(
      'ready',
    )
  })

  it('is offline when the fetch waits for a connection with no data', () => {
    expect(
      queryView({ data: undefined, fetchStatus: 'paused', isError: false }),
    ).toBe('offline')
  })

  it('is an error when the fetch failed with no data', () => {
    expect(
      queryView({ data: undefined, fetchStatus: 'idle', isError: true }),
    ).toBe('error')
  })

  it('is loading while the first fetch runs', () => {
    expect(
      queryView({ data: undefined, fetchStatus: 'fetching', isError: false }),
    ).toBe('loading')
  })
})
