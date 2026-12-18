import { Dexie, type EntityTable } from 'dexie'

import type { Draft, DraftStorage } from './drafts'
import type { OutboxStorage } from './outbox'
import { withContextKind, type OutboxEntry } from './outbox-rules'

// The app's IndexedDB database (spec "Offline core"): the outbox, the
// persisted TanStack Query cache, and the device drafts (drafts.ts).

type CacheRow = { key: string; value: string }

const db = new Dexie('fitnessapp') as Dexie & {
  outbox: EntityTable<OutboxEntry, 'seq'>
  queryCache: EntityTable<CacheRow, 'key'>
  drafts: Dexie.Table<Draft, [string, string, string]>
}

db.version(1).stores({
  // `seq` (auto-increment) is the send order.
  outbox: '++seq, userId, [userId+rowKey]',
  queryCache: 'key',
})

// Version 2 (wave 2): the drafts table, and outbox contexts tagged with
// their kind (entries stored by step 8 are training sessions). The other
// tables and their rows are kept.
db.version(2)
  .stores({
    outbox: '++seq, userId, [userId+rowKey]',
    queryCache: 'key',
    drafts: '[userId+kind+key], userId',
  })
  .upgrade((tx) =>
    tx
      .table<OutboxEntry>('outbox')
      .toCollection()
      .modify((entry) => {
        entry.context = withContextKind(entry).context
      }),
  )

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

export const dexieDraftStorage: DraftStorage = {
  get: (userId, kind, key) => db.drafts.get([userId, kind, key]),
  put: async (draft) => {
    await db.drafts.put(draft)
  },
  remove: (userId, kind, key) => db.drafts.delete([userId, kind, key]),
  countUser: (userId) => db.drafts.where('userId').equals(userId).count(),
  removeUser: async (userId) => {
    await db.drafts.where('userId').equals(userId).delete()
  },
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
