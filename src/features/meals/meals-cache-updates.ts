import type { CacheUpdates } from '@/lib/offline/cache-updates'

import { applySentMealLog, type MealLogsData } from './meal-logs-cache'
import { mealKeys } from './meals-api'

/**
 * Keeps the cached meal logs in step with the outbox (registered in
 * src/app/providers.tsx): a sent tick goes into every cached meal-log list
 * of that user before its entry is removed (a refetch in flight is
 * cancelled first, so it can't bring back the old value), and after a flush
 * that sent one, the lists are refetched.
 */
export const mealsCacheUpdates: CacheUpdates = {
  tables: ['meal_logs'],
  onSent(queryClient, entry, row) {
    const filters = { queryKey: mealKeys.logsAll(entry.userId) }
    void queryClient.cancelQueries(filters)
    queryClient.setQueriesData<MealLogsData>(filters, (data) =>
      data ? applySentMealLog(data, entry, row) : data,
    )
  },
  onFlushed(queryClient) {
    void queryClient.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === 'athlete' && query.queryKey[2] === 'meal-logs',
    })
  },
}
