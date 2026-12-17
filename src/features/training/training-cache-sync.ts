import type { QueryClient } from '@tanstack/react-query'

import type { Outbox } from '@/lib/offline/outbox'

import { applySentEntry, type LogsData } from './logs-cache'
import { athleteKeys } from './training-api'

/**
 * Keeps the athlete's cached logs in step with the outbox: a sent row goes
 * into the cache before its entry is removed (so the screen never shows the
 * value from before the write), and after a flush that sent anything the
 * logs are refetched.
 */
export function registerTrainingCacheSync(
  outbox: Outbox,
  queryClient: QueryClient,
): () => void {
  const stopSent = outbox.onSent((entry, row) => {
    queryClient.setQueriesData<LogsData>(
      { queryKey: athleteKeys.logsAll(entry.userId) },
      (data) => (data ? applySentEntry(data, entry, row) : data),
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
