import type { QueryClient } from '@tanstack/react-query'

import type { Outbox } from './outbox'
import type { OutboxEntry, OutboxTable } from './outbox-rules'

/**
 * How one feature keeps its cached queries in step with the outbox. Each
 * athlete feature exports one and the app registers them all at start
 * (src/app/providers.tsx).
 */
export type CacheUpdates = {
  /** The outbox tables whose rows this feature's queries hold. */
  tables: readonly OutboxTable[]
  /**
   * An entry of those tables was accepted by the server: write the returned
   * row (null for a delete) into the cache. Runs before the entry leaves
   * the outbox, so the screen never falls back to the value from before
   * the write.
   */
  onSent?(
    queryClient: QueryClient,
    entry: OutboxEntry,
    row: Record<string, unknown> | null,
  ): void
  /** A flush ended that sent at least one entry of those tables. */
  onFlushed?(queryClient: QueryClient): void
}

/** Wires the features' cache updates to the outbox. Returns the stop. */
export function registerCacheUpdates(
  outbox: Pick<Outbox, 'onSent' | 'onFlushed'>,
  queryClient: QueryClient,
  features: readonly CacheUpdates[],
): () => void {
  // The tables sent since the last flush ended.
  const sentTables = new Set<OutboxTable>()
  const stopSent = outbox.onSent((entry, row) => {
    sentTables.add(entry.table)
    for (const feature of features) {
      if (feature.tables.includes(entry.table)) {
        feature.onSent?.(queryClient, entry, row)
      }
    }
  })
  const stopFlushed = outbox.onFlushed(() => {
    const sent = [...sentTables]
    sentTables.clear()
    for (const feature of features) {
      if (sent.some((table) => feature.tables.includes(table))) {
        feature.onFlushed?.(queryClient)
      }
    }
  })
  return () => {
    stopSent()
    stopFlushed()
  }
}
