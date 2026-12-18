// Device drafts (wave 2 shared design, base item 7): data kept on the phone
// before it is sent, such as a check-in being filled in. Not the outbox: a
// draft is never sent by itself; the screen turns it into outbox changes
// when the athlete sends it. Tagged by user: the logout button counts and
// clears them with the outbox entries; any other sign-out keeps them.

/** What a draft is for. Its `key` says which one (e.g. the week Monday). */
export type DraftKind = 'checkin' | 'measurements'

export type Draft = {
  userId: string
  kind: DraftKind
  key: string
  data: unknown
  /** Device clock, ms: only for the device's own use, never sent. */
  updatedAt: number
}

/** Where drafts live (Dexie in the app, memory in tests). */
export interface DraftStorage {
  get(userId: string, kind: DraftKind, key: string): Promise<Draft | undefined>
  put(draft: Draft): Promise<void>
  remove(userId: string, kind: DraftKind, key: string): Promise<void>
  countUser(userId: string): Promise<number>
  removeUser(userId: string): Promise<void>
}

export function createDrafts(storage: DraftStorage, now: () => number) {
  return {
    /** Saves (or replaces) a draft; a copy of `data` is stored. */
    saveDraft(
      userId: string,
      kind: DraftKind,
      key: string,
      data: unknown,
    ): Promise<void> {
      return storage.put({
        userId,
        kind,
        key,
        data: structuredClone(data),
        updatedAt: now(),
      })
    },

    /** The draft's data, or undefined when there is none. */
    async getDraft<T>(
      userId: string,
      kind: DraftKind,
      key: string,
    ): Promise<T | undefined> {
      return (await storage.get(userId, kind, key))?.data as T | undefined
    },

    deleteDraft(userId: string, kind: DraftKind, key: string): Promise<void> {
      return storage.remove(userId, kind, key)
    },

    /** How many drafts this user has on the device. */
    countDraftsFor(userId: string): Promise<number> {
      return storage.countUser(userId)
    },

    /** Deletes every draft of this user (the logout button). */
    clearDraftsFor(userId: string): Promise<void> {
      return storage.removeUser(userId)
    },
  }
}

export type Drafts = ReturnType<typeof createDrafts>
