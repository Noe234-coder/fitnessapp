import type { QueryClient } from '@tanstack/react-query'

import type { CacheUpdates } from '@/lib/offline/cache-updates'
import { applySentRow, type OutboxEntry } from '@/lib/offline/outbox-rules'

import { checkinKeys } from './checkin-api'

function keyOf(entry: OutboxEntry) {
  return entry.table === 'weekly_checkins'
    ? checkinKeys.checkins(entry.userId)
    : checkinKeys.measurements(entry.userId)
}

/**
 * Keeps the cached check-ins and measurements in step with the outbox: a
 * sent row replaces (or adds, or for a delete removes) the row with its
 * natural key before the entry leaves the outbox, so the screen never shows
 * the value from before the write; a refetch in flight is cancelled first.
 * After a flush that sent one, both lists are refetched.
 */
export const checkinCacheUpdates: CacheUpdates = {
  tables: ['weekly_checkins', 'body_measurements'],
  onSent(queryClient: QueryClient, entry, row) {
    const queryKey = keyOf(entry)
    void queryClient.cancelQueries({ queryKey })
    queryClient.setQueryData<object[]>(queryKey, (rows) =>
      rows ? applySentRow(rows, entry, row) : rows,
    )
  },
  onFlushed(queryClient) {
    void queryClient.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === 'athlete' &&
        (query.queryKey[2] === 'checkins' ||
          query.queryKey[2] === 'measurements'),
    })
  },
}
