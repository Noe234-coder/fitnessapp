import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import type { Query } from '@tanstack/react-query'
import type { PersistedClient } from '@tanstack/react-query-persist-client'

// The persisted query cache (spec "Offline core"): only the athlete's
// queries (keys starting with 'athlete') are saved to IndexedDB, for 30
// days, under a buster that includes the user id, so one user's cache is
// never restored for another.

export const PERSIST_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

/** The first element of every athlete query key. */
export const ATHLETE_QUERY_PREFIX = 'athlete'

export function persistBuster(userId: string): string {
  return `v1:${userId}`
}

export function shouldPersistQuery(query: Query): boolean {
  return (
    query.queryKey[0] === ATHLETE_QUERY_PREFIX &&
    query.state.status === 'success'
  )
}

/**
 * A persister over `storage` that only ever writes the active user's cache.
 * Saves are throttled, so one can run after a sign-out: the check happens
 * when the save runs, and a save for any other buster is dropped.
 */
export function createGatedPersister(
  storage: Parameters<typeof createAsyncStoragePersister>[0]['storage'],
) {
  let activeBuster: string | null = null
  const persister = createAsyncStoragePersister({
    storage,
    key: 'fitnessapp-query-cache',
    serialize(client: PersistedClient) {
      if (client.buster !== activeBuster) throw new Error('inactive buster')
      return JSON.stringify(client)
    },
  })
  return {
    persister,
    /** The user whose cache may be saved; null while signed out. */
    setActiveUser(userId: string | null) {
      activeBuster = userId === null ? null : persistBuster(userId)
    },
  }
}
