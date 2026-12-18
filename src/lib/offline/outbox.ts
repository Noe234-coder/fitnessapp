// The outbox (docs/superpowers/specs/2026-12-17-athlete-training-design.md,
// "Offline core"): athlete writes are stored on the device first, then sent
// one at a time, in order, as upserts or deletes on each row's natural key.
//
// Written against OutboxStorage, so the tests run it with an in-memory
// storage (memory-storage.ts) and the app with Dexie (db.ts).

import {
  entriesOfGroup,
  isHeld,
  mergeChange,
  rowKey,
  type NewOutboxEntry,
  type OutboxChange,
  type OutboxEntry,
} from './outbox-rules'
import { classifyWriteError } from './write-errors'

/** Where the entries live. Every method works on copies. */
export interface OutboxStorage {
  /** A user's entries, in send order (`seq`). */
  list(userId: string): Promise<OutboxEntry[]>
  findByRowKey(userId: string, rowKey: string): Promise<OutboxEntry | undefined>
  get(seq: number): Promise<OutboxEntry | undefined>
  /** Stores a new entry at the end; returns its `seq`. */
  add(entry: NewOutboxEntry): Promise<number>
  put(entry: OutboxEntry): Promise<void>
  remove(seqs: number[]): Promise<void>
  removeUser(userId: string): Promise<void>
  /** Runs `fn` as one transaction (only storage calls inside). */
  atomically<T>(fn: () => Promise<T>): Promise<T>
}

/** The server's answer to one entry; `row` is the written row, if any. */
export type SendResult =
  | { ok: true; row: Record<string, unknown> | null }
  | { ok: false; error: unknown }

export type OutboxDeps = {
  storage: OutboxStorage
  send(entry: OutboxEntry): Promise<SendResult>
  isOnline(): boolean
  /** The signed-in user: only his entries are sent and shown. */
  currentUserId(): string | null
  now(): number
  newId(): string
  /**
   * Runs a flush while holding a lock shared by the app's tabs (Web Locks),
   * so two tabs never send the same entry at once. Optional.
   */
  withLock?<T>(run: () => Promise<T>): Promise<T>
}

export function createOutbox(deps: OutboxDeps) {
  const { storage } = deps
  const listeners = new Set<() => void>()
  const sentListeners = new Set<
    (entry: OutboxEntry, row: Record<string, unknown> | null) => void
  >()
  const flushedListeners = new Set<(sentAny: boolean) => void>()
  let snapshot: OutboxEntry[] = []
  let running: Promise<void> | null = null
  let runAgain = false
  // Storage writes run one after another, so two quick changes of the same
  // row never read the same old entry.
  let queue: Promise<unknown> = Promise.resolve()

  function serial<T>(fn: () => Promise<T>): Promise<T> {
    const result = queue.then(() => storage.atomically(fn))
    queue = result.catch(() => undefined)
    return result
  }

  async function reload(): Promise<void> {
    const userId = deps.currentUserId()
    snapshot = userId ? await storage.list(userId) : []
    for (const listener of listeners) listener()
  }

  async function update(
    seq: number,
    change: (entry: OutboxEntry) => OutboxEntry | null,
  ): Promise<void> {
    await serial(async () => {
      const current = await storage.get(seq)
      if (!current) return
      const next = change(current)
      if (next) await storage.put(next)
      else await storage.remove([seq])
    })
  }

  /** Sends what can be sent now. Returns whether anything was sent. */
  async function runOnce(): Promise<boolean> {
    const userId = deps.currentUserId()
    if (!userId || !deps.isOnline()) return false
    let sentAny = false
    const candidates = await storage.list(userId)
    for (const candidate of candidates) {
      if (deps.currentUserId() !== userId || !deps.isOnline()) break
      const entries = await storage.list(userId)
      const entry = entries.find((row) => row.seq === candidate.seq)
      if (!entry || entry.status !== 'pending' || isHeld(entry, entries)) {
        continue
      }
      await update(entry.seq, (current) => ({
        ...current,
        attempts: current.attempts + 1,
      }))

      let result: SendResult
      try {
        result = await deps.send(entry)
      } catch (error) {
        result = { ok: false, error }
      }

      if (result.ok) {
        sentAny = true
        // Before the entry goes: the screens must never fall back to the
        // value the server had before this write.
        for (const listener of sentListeners) listener(entry, result.row)
        await update(entry.seq, (current) =>
          // Changed while it was being sent: keep it, it is sent again.
          current.revision === entry.revision
            ? null
            : { ...current, lastError: null },
        )
        await reload()
        continue
      }

      const { retry, reason } = classifyWriteError(result.error)
      await update(entry.seq, (current) =>
        // Changed while it was being sent: the refusal was for the old
        // values, so the new revision stays pending and is sent again.
        current.revision === entry.revision
          ? {
              ...current,
              lastError: reason,
              status: retry ? current.status : 'failed',
            }
          : { ...current, lastError: retry ? reason : null },
      )
      await reload()
      // Retried at the next trigger (focus, online, a new write), not now.
      if (retry) break
    }
    return sentAny
  }

  function flush(): Promise<void> {
    if (running) {
      runAgain = true
      return running
    }
    const withLock =
      deps.withLock ?? (<T>(run: () => Promise<T>): Promise<T> => run())
    running = (async () => {
      let sentAny: boolean
      try {
        sentAny = await withLock(async () => {
          let sent = false
          do {
            runAgain = false
            if (await runOnce()) sent = true
            // Another tab may have sent entries while this one waited.
            if (!runAgain) await reload()
          } while (runAgain)
          return sent
        })
      } finally {
        running = null
      }
      for (const listener of flushedListeners) listener(sentAny)
    })()
    return running
  }

  return {
    /** Stores a change (merged into the row's pending entry), then flushes. */
    async enqueue(change: OutboxChange): Promise<void> {
      await serial(async () => {
        const existing = await storage.findByRowKey(
          change.userId,
          rowKey(change.table, change.key),
        )
        const next = mergeChange(existing, change, {
          id: deps.newId(),
          now: deps.now(),
        })
        if (next === existing) return
        if ('seq' in next) await storage.put(next)
        else await storage.add(next)
      })
      await reload()
      void flush()
    },

    flush,

    /** Clears the failed state of an error group and sends it again. */
    async retryGroup(groupKey: string): Promise<void> {
      const userId = deps.currentUserId()
      if (!userId) return
      const targets = entriesOfGroup(groupKey, await storage.list(userId))
      for (const target of targets) {
        await update(target.seq, (current) => ({
          ...current,
          status: 'pending',
          lastError: null,
        }))
      }
      await reload()
      await flush()
    },

    /** Deletes an error group's entries: those changes are lost. */
    async discardGroup(groupKey: string): Promise<void> {
      const userId = deps.currentUserId()
      if (!userId) return
      const targets = entriesOfGroup(groupKey, await storage.list(userId))
      await serial(() => storage.remove(targets.map((entry) => entry.seq)))
      await reload()
    },

    /** Deletes every entry of a user (the logout button). */
    async clearUser(userId: string): Promise<void> {
      await serial(() => storage.removeUser(userId))
      await reload()
    },

    async countFor(userId: string): Promise<number> {
      return (await storage.list(userId)).length
    },

    /** Re-reads the signed-in user's entries (after a user change). */
    reload,

    /** The signed-in user's entries, in send order. */
    getSnapshot: (): OutboxEntry[] => snapshot,

    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    /** Called after each successful send, before the entry is removed. */
    onSent(
      listener: (
        entry: OutboxEntry,
        row: Record<string, unknown> | null,
      ) => void,
    ): () => void {
      sentListeners.add(listener)
      return () => sentListeners.delete(listener)
    },

    /** Called after each flush, with whether anything was sent. */
    onFlushed(listener: (sentAny: boolean) => void): () => void {
      flushedListeners.add(listener)
      return () => flushedListeners.delete(listener)
    },
  }
}

export type Outbox = ReturnType<typeof createOutbox>
