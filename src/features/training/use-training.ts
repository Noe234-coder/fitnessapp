import { useQueries, useQuery } from '@tanstack/react-query'

import { useAuth } from '@/features/auth/auth-context'
import { useOutboxEntries } from '@/features/sync/use-outbox'

import { overlayLogs, type LogsData } from './logs-cache'
import { queryView, type QueryView } from './query-view'
import { logsQuery, planQuery, type Block } from './training-api'

/** The signed-in user's id ('' while there is none). */
export function useUserId(): string {
  const { user } = useAuth()
  return user?.id ?? ''
}

/** His blocks: every summary, and the trees the phone keeps. */
export function usePlan() {
  return useQuery(planQuery(useUserId()))
}

/** Finds a training day's name in the cached blocks (null if not there). */
export function useDayName(): (trainingDayId: string) => string | null {
  const blocks = usePlan().data?.blocks ?? []
  return (trainingDayId) =>
    blocks
      .flatMap((block) => block.days)
      .find((day) => day.id === trainingDayId)?.name ?? null
}

/**
 * The logs of every block whose tree is cached (for offline use), keyed
 * by mesocycle id, with the pending outbox entries applied.
 */
export function useBlockLogs(blocks: readonly Block[]) {
  const userId = useUserId()
  const entries = useOutboxEntries()
  const results = useQueries({
    queries: blocks.map((block) => logsQuery(userId, block)),
  })
  const pending = results.some((result) => result.isPending)
  const error = results.some((result) => result.isError && !result.data)
  // Cheap: a block has a few thousand rows at most, and few pending entries.
  const byBlock = new Map<string, LogsData>()
  const views = new Map<string, QueryView>()
  results.forEach((result, index) => {
    const block = blocks[index]
    if (block) views.set(block.id, queryView(result))
    if (result.data) {
      byBlock.set(result.data.mesocycleId, overlayLogs(result.data, entries))
    }
  })
  return {
    byBlock,
    /** What to show for a block's logs (query-view.ts). */
    viewOf: (blockId: string): QueryView => views.get(blockId) ?? 'loading',
    pending,
    error,
    refetch: () => results.map((result) => result.refetch()),
  }
}
