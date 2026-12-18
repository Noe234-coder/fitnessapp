import { useSyncExternalStore } from 'react'

import type { OutboxEntry } from '@/lib/offline/outbox-rules'

import { outbox } from './sync'

/** The signed-in user's outbox entries, in send order. */
export function useOutboxEntries(): OutboxEntry[] {
  return useSyncExternalStore(outbox.subscribe, outbox.getSnapshot)
}
