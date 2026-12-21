import { useQuery } from '@tanstack/react-query'

import { useOutboxEntries } from '@/features/sync/use-outbox'
import { useUserId } from '@/features/training/use-training'

import { dailyMetricsQuery } from './daily-api'
import { overlayDaily } from './daily-cache'

/** His daily metrics, cached rows with the pending changes on top. */
export function useDailyMetrics() {
  const userId = useUserId()
  const entries = useOutboxEntries()
  const query = useQuery(dailyMetricsQuery(userId))
  const rows = overlayDaily(query.data ?? [], entries).filter(
    (row) => row.athlete_id === userId,
  )
  return { userId, query, rows }
}
