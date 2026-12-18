import { afterEach, describe, expect, it, vi } from 'vitest'

import { queryClient } from './query-client'

afterEach(() => {
  queryClient.clear()
  vi.useRealTimers()
})

describe('queryClient', () => {
  it('keeps an unobserved athlete query (restored from the persisted cache)', async () => {
    vi.useFakeTimers()
    queryClient.setQueryData(['athlete', 'u1', 'blocks'], [{ id: 'b1' }])
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000)
    expect(queryClient.getQueryData(['athlete', 'u1', 'blocks'])).toEqual([
      { id: 'b1' },
    ])
  })

  it('shows cached athlete data offline first', () => {
    expect(
      queryClient.getQueryDefaults(['athlete', 'u1', 'blocks']).networkMode,
    ).toBe('offlineFirst')
  })
})
