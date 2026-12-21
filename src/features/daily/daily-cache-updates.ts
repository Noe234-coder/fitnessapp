import type { CacheUpdates } from '@/lib/offline/cache-updates'

import { dailyKeys } from './daily-api'
import { applySentDaily, type DailyRow } from './daily-cache'

/**
 * Keeps the cached daily metrics in step with the outbox (registered in
 * src/app/providers.tsx): a sent day goes into the cache before its entry
 * is removed (a refetch in flight is cancelled first), and after a flush
 * that sent one, the rows are refetched.
 */
export const dailyCacheUpdates: CacheUpdates = {
  tables: ['daily_metrics'],
  onSent(queryClient, entry, row) {
    const queryKey = dailyKeys.metrics(entry.userId)
    void queryClient.cancelQueries({ queryKey })
    queryClient.setQueryData<DailyRow[]>(queryKey, (rows) =>
      rows ? applySentDaily(rows, entry, row) : rows,
    )
  },
  onFlushed(queryClient) {
    void queryClient.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === 'athlete' &&
        query.queryKey[2] === 'daily-metrics',
    })
  },
}
