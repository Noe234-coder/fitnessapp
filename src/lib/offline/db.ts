import { Dexie, type EntityTable } from 'dexie'

import type { OutboxStorage } from './outbox'
import type { OutboxEntry } from './outbox-rules'

// The app's IndexedDB database (spec "Offline core"): the outbox, and the
// persisted TanStack Query cache.

type CacheRow = { key: string; value: string }

const db = new Dexie('fitnessapp') as Dexie & {
  outbox: EntityTable<OutboxEntry, 'seq'>
  queryCache: EntityTable<CacheRow, 'key'>
}

db.version(1).stores({
  // `seq` (auto-increment) is the send order.
  outbox: '++seq, userId, [userId+rowKey]',
  queryCache: 'key',
})

export const dexieOutboxStorage: OutboxStorage = {
  list: (userId) => db.outbox.where('userId').equals(userId).sortBy('seq'),
  findByRowKey: (userId, rowKey) =>
    db.outbox.where('[userId+rowKey]').equals([userId, rowKey]).first(),
  get: (seq) => db.outbox.get(seq),
  // Dexie fills in `seq`.
  add: (entry) => db.outbox.add(entry as OutboxEntry),
  put: async (entry) => {
    await db.outbox.put(entry)
  },
  remove: (seqs) => db.outbox.bulkDelete(seqs),
  removeUser: async (userId) => {
    await db.outbox.where('userId').equals(userId).delete()
  },
  atomically: (fn) => db.transaction('rw', db.outbox, fn),
}

/** Key-value storage for the query cache persister. */
export const queryCacheStorage = {
  getItem: async (key: string) => (await db.queryCache.get(key))?.value,
  setItem: async (key: string, value: string) => {
    await db.queryCache.put({ key, value })
  },
  removeItem: async (key: string) => {
    await db.queryCache.delete(key)
  },
}
