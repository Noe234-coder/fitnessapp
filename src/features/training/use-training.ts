import { useQueries, useQuery } from '@tanstack/react-query'

import { useAuth } from '@/features/auth/auth-context'
import { useOutboxEntries } from '@/features/sync/use-outbox'

import { overlayLogs, type LogsData } from './logs-cache'
import { blocksQuery, logsQuery, type Block } from './training-api'

/** The signed-in user's id ('' while there is none). */
export function useUserId(): string {
  const { user } = useAuth()
  return user?.id ?? ''
}

/** His two most recent non-draft blocks. */
export function useBlocks() {
  return useQuery(blocksQuery(useUserId()))
}

/**
 * The logs of every cached block (both are cached for offline use), keyed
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
  for (const result of results) {
    if (result.data) {
      byBlock.set(result.data.mesocycleId, overlayLogs(result.data, entries))
    }
  }
  return {
    byBlock,
    pending,
    error,
    refetch: () => results.map((r) => void r.refetch()),
  }
}
