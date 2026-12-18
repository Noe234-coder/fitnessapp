import type { Draft, DraftStorage } from './drafts'
import type { OutboxStorage } from './outbox'
import type { OutboxEntry } from './outbox-rules'

/**
 * An OutboxStorage kept in memory: the tests' stand-in for the Dexie one
 * (Dexie does not run in the node test environment).
 */
export function createMemoryOutboxStorage(): OutboxStorage {
  const rows = new Map<number, OutboxEntry>()
  let lastSeq = 0
  const copy = (entry: OutboxEntry) => structuredClone(entry)

  return {
    async list(userId) {
      return [...rows.values()]
        .filter((entry) => entry.userId === userId)
        .sort((a, b) => a.seq - b.seq)
        .map(copy)
    },
    async findByRowKey(userId, rowKey) {
      const entry = [...rows.values()].find(
        (row) => row.userId === userId && row.rowKey === rowKey,
      )
      return entry && copy(entry)
    },
    async get(seq) {
      const entry = rows.get(seq)
      return entry && copy(entry)
    },
    async add(entry) {
      lastSeq += 1
      rows.set(lastSeq, { ...structuredClone(entry), seq: lastSeq })
      return lastSeq
    },
    async put(entry) {
      rows.set(entry.seq, copy(entry))
    },
    async remove(seqs) {
      for (const seq of seqs) rows.delete(seq)
    },
    async removeUser(userId) {
      for (const [seq, entry] of rows) {
        if (entry.userId === userId) rows.delete(seq)
      }
    },
    atomically: (fn) => fn(),
  }
}

/** A DraftStorage kept in memory, for the tests. */
export function createMemoryDraftStorage(): DraftStorage {
  const rows = new Map<string, Draft>()
  const id = (userId: string, kind: string, key: string) =>
    JSON.stringify([userId, kind, key])

  return {
    async get(userId, kind, key) {
      const draft = rows.get(id(userId, kind, key))
      return draft && structuredClone(draft)
    },
    async put(draft) {
      rows.set(id(draft.userId, draft.kind, draft.key), structuredClone(draft))
    },
    async remove(userId, kind, key) {
      rows.delete(id(userId, kind, key))
    },
    async countUser(userId) {
      return [...rows.values()].filter((draft) => draft.userId === userId)
        .length
    },
    async removeUser(userId) {
      for (const [rowId, draft] of rows) {
        if (draft.userId === userId) rows.delete(rowId)
      }
    },
  }
}
