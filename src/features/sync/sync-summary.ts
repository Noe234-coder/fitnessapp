import type { OutboxEntry } from '@/lib/offline/outbox-rules'
import type { WriteErrorReason } from '@/lib/offline/write-errors'

/** What the small sync indicator says (spec "Week view"). */
export type SyncSummary =
  | { kind: 'saved' }
  | { kind: 'offline'; count: number }
  | { kind: 'pending'; count: number; reason: WriteErrorReason | null }
  | { kind: 'failed'; count: number }

/**
 * Failed changes first (they need the athlete), then no connection, then
 * changes waiting (with the last retryable error, if any), then all saved.
 */
export function syncSummary(
  entries: readonly OutboxEntry[],
  online: boolean,
): SyncSummary {
  const failed = entries.filter((entry) => entry.status === 'failed').length
  if (failed > 0) return { kind: 'failed', count: failed }
  if (!online) return { kind: 'offline', count: entries.length }
  if (entries.length === 0) return { kind: 'saved' }
  const reason = entries.find((entry) => entry.lastError)?.lastError ?? null
  return { kind: 'pending', count: entries.length, reason }
}
