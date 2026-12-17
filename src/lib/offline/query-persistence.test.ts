import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'

import {
  PERSIST_MAX_AGE_MS,
  persistBuster,
  shouldPersistQuery,
} from './query-persistence'

function query(queryKey: unknown[], data?: unknown) {
  const client = new QueryClient()
  if (data !== undefined) client.setQueryData(queryKey, data)
  else client.getQueryCache().build(client, { queryKey })
  const built = client.getQueryCache().find({ queryKey })
  if (!built) throw new Error('no query')
  return built
}

describe('shouldPersistQuery', () => {
  it("persists the athlete's successful queries", () => {
    expect(shouldPersistQuery(query(['athlete', 'u1', 'blocks'], []))).toBe(
      true,
    )
  })

  it('never persists trainer or other queries', () => {
    expect(shouldPersistQuery(query(['builder', 'templates', 't1'], []))).toBe(
      false,
    )
    expect(shouldPersistQuery(query(['athletes'], []))).toBe(false)
  })

  it('does not persist a query without data', () => {
    expect(shouldPersistQuery(query(['athlete', 'u1', 'blocks']))).toBe(false)
  })
})

describe('persist options', () => {
  it('keeps 30 days, per user', () => {
    expect(PERSIST_MAX_AGE_MS).toBe(30 * 24 * 60 * 60 * 1000)
    expect(persistBuster('u1')).toBe('v1:u1')
    expect(persistBuster('u2')).not.toBe(persistBuster('u1'))
  })
})
