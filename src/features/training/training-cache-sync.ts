import type { QueryClient } from '@tanstack/react-query'

import type { Outbox } from '@/lib/offline/outbox'

import { applySentEntry, type LogsData } from './logs-cache'
import { athleteKeys } from './training-api'

/**
 * Keeps the athlete's cached logs in step with the outbox: a sent row goes
 * into the cache before its entry is removed (so the screen never shows the
 * value from before the write; a refetch in flight is cancelled first), and
 * after a flush that sent anything the logs are refetched.
 */
export function registerTrainingCacheSync(
  outbox: Outbox,
  queryClient: QueryClient,
): () => void {
  const stopSent = outbox.onSent((entry, row) => {
    const filters = { queryKey: athleteKeys.logsAll(entry.userId) }
    // A refetch started before this write would land after it with the old
    // values: cancel it (the flush's invalidation fetches again).
    void queryClient.cancelQueries(filters)
    queryClient.setQueriesData<LogsData>(filters, (data) =>
      data ? applySentEntry(data, entry, row) : data,
    )
  })
  const stopFlushed = outbox.onFlushed((sentAny) => {
    if (!sentAny) return
    void queryClient.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === 'athlete' && query.queryKey[2] === 'logs',
    })
  })
  return () => {
    stopSent()
    stopFlushed()
  }
}
