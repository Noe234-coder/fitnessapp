// The retry timer (spec "Flush"): while the app is open and online, entries
// that failed with a retryable error (network, 5xx, 401, 408, 429) are sent
// again after 30 s, 60 s, 120 s, … at most every 5 minutes, without waiting
// for a focus or `online` event. Pure: the timer functions are injected.

import type { OutboxEntry } from '@/lib/offline/outbox-rules'

const BASE_MS = 30_000
const MAX_MS = 5 * 60_000

/** The delay before the retry number `step` (0 is the first). */
export function retryDelayMs(step: number): number {
  return Math.min(BASE_MS * 2 ** step, MAX_MS)
}

/**
 * Whether an entry waits for a retry: still pending after a retryable
 * error (a refused entry is 'failed'; a new or held one has no error).
 */
export function retryWaiting(entries: readonly OutboxEntry[]): boolean {
  return entries.some(
    (entry) => entry.status === 'pending' && entry.lastError !== null,
  )
}

export type RetryTimerDeps<Id> = {
  /** Flushes the outbox. */
  run(): void
  setTimer(fn: () => void, ms: number): Id
  clearTimer(id: Id): void
}

export function createRetryTimer<Id>(deps: RetryTimerDeps<Id>) {
  let timer: { id: Id } | null = null
  let step = 0

  function clear() {
    if (timer) deps.clearTimer(timer.id)
    timer = null
  }

  return {
    /**
     * After each flush: `waiting` is whether retryable entries are still
     * pending while online. Arms the next retry (once), or resets.
     */
    update(waiting: boolean) {
      if (!waiting) {
        clear()
        step = 0
        return
      }
      if (timer) return
      const ms = retryDelayMs(step)
      step += 1
      timer = {
        id: deps.setTimer(() => {
          timer = null
          deps.run()
        }, ms),
      }
    },

    /** Stops retrying (sign-out, offline) and resets the backoff. */
    cancel() {
      clear()
      step = 0
    },
  }
}
