import { IsRestoringProvider } from '@tanstack/react-query'
import {
  persistQueryClientRestore,
  persistQueryClientSubscribe,
} from '@tanstack/react-query-persist-client'
import { useEffect, useState, type ReactNode } from 'react'

import { useAuth } from '@/features/auth/auth-context'
import {
  PERSIST_MAX_AGE_MS,
  persistBuster,
  shouldPersistQuery,
} from '@/lib/offline/query-persistence'
import { queryClient } from '@/lib/query-client'

import { cachePersistence } from './sync'

/** A restore that takes longer than this is given up: the app goes on. */
const RESTORE_TIMEOUT_MS = 3000

/**
 * Restores the signed-in user's persisted athlete queries, then keeps saving
 * them. Queries wait (`useIsRestoring`) until the restore is done, so cached
 * data shows at once instead of a request that may never answer offline.
 * A cache saved for another user (other buster) is discarded.
 */
export function PersistedQueries({ children }: { children: ReactNode }) {
  const { status, user } = useAuth()
  const userId = status === 'signed_in' ? (user?.id ?? null) : null
  const [restoredFor, setRestoredFor] = useState<string | null>(null)

  useEffect(() => {
    if (userId === null) return
    let cancelled = false
    let unsubscribe: (() => void) | undefined
    const options = {
      queryClient,
      persister: cachePersistence.persister,
      maxAge: PERSIST_MAX_AGE_MS,
      buster: persistBuster(userId),
      dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
    }
    cachePersistence.setActiveUser(userId)
    const timeout = new Promise<void>((resolve) =>
      setTimeout(resolve, RESTORE_TIMEOUT_MS),
    )
    void Promise.race([persistQueryClientRestore(options), timeout])
      .catch(() => undefined)
      .then(() => {
        if (cancelled) return
        unsubscribe = persistQueryClientSubscribe(options)
        setRestoredFor(userId)
      })
    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [userId])

  const isRestoring = userId !== null && restoredFor !== userId
  return (
    <IsRestoringProvider value={isRestoring}>{children}</IsRestoringProvider>
  )
}
