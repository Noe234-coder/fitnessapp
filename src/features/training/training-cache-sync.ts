import type { CacheUpdates } from '@/lib/offline/cache-updates'

import { applySentEntry, type LogsData } from './logs-cache'
import { athleteKeys } from './training-api'

/**
 * Keeps the athlete's cached logs in step with the outbox: a sent row goes
 * into the cache before its entry is removed (so the screen never shows the
 * value from before the write; a refetch in flight is cancelled first), and
 * after a flush that sent a session or a set the logs are refetched.
 */
export const trainingCacheUpdates: CacheUpdates = {
  tables: ['training_sessions', 'set_logs'],
  onSent(queryClient, entry, row) {
    const filters = { queryKey: athleteKeys.logsAll(entry.userId) }
    // A refetch started before this write would land after it with the old
    // values: cancel it (the flush's invalidation fetches again).
    void queryClient.cancelQueries(filters)
    queryClient.setQueriesData<LogsData>(filters, (data) =>
      data ? applySentEntry(data, entry, row) : data,
    )
  },
  onFlushed(queryClient) {
    void queryClient.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === 'athlete' && query.queryKey[2] === 'logs',
    })
  },
}
