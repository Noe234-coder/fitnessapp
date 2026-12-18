import { authStore } from '@/features/auth/auth'
import {
  dexieDraftStorage,
  dexieOutboxStorage,
  queryCacheStorage,
} from '@/lib/offline/db'
import { createDrafts } from '@/lib/offline/drafts'
import { createOutbox } from '@/lib/offline/outbox'
import { createGatedPersister } from '@/lib/offline/query-persistence'
import { sendEntry } from '@/lib/offline/send'
import { queryClient } from '@/lib/query-client'

import { clearUnsent } from './logout-data'
import { createRetryTimer, retryWaiting } from './retry-timer'

// The app's outbox and persisted cache, wired to the auth state (spec
// "Offline core"):
// - only the signed-in user's entries are sent and shown;
// - flushes on app open, window focus, the page becoming visible, the
//   `online` event, and after each write (outbox.enqueue), one tab at a
//   time (Web Locks); while a retryable error waits and the device is
//   online, again after 30 s, 60 s, … at most every 5 min (retry-timer.ts);
// - any sign-out clears the query cache, in memory and persisted, but keeps
//   the outbox: those entries are sent when the same user signs in again.
//   The logout button also clears his entries and his drafts
//   (clearOfflineDataForLogout); any other sign-out keeps both.
// Nothing here ever signs out.

function currentUserId(): string | null {
  const state = authStore.getState()
  return state.status === 'signed_in' ? (state.user?.id ?? null) : null
}

/**
 * Flushes hold a Web Lock shared by every tab of the app, so two tabs never
 * send the same entry at once. Without Web Locks, each tab flushes alone.
 */
function withTabLock<T>(run: () => Promise<T>): Promise<T> {
  if ('locks' in navigator) {
    return navigator.locks.request('fitnessapp-outbox', () => run())
  }
  return run()
}

export const outbox = createOutbox({
  storage: dexieOutboxStorage,
  send: sendEntry,
  isOnline: () => navigator.onLine,
  currentUserId,
  now: () => Date.now(),
  newId: () => crypto.randomUUID(),
  withLock: withTabLock,
})

/**
 * The device drafts (lib/offline/drafts.ts): saveDraft, getDraft,
 * deleteDraft, countDraftsFor, clearDraftsFor.
 */
export const drafts = createDrafts(dexieDraftStorage, () => Date.now())

export const cachePersistence = createGatedPersister(queryCacheStorage)

async function clearQueryCache(): Promise<void> {
  cachePersistence.setActiveUser(null)
  queryClient.clear()
  try {
    await cachePersistence.persister.removeClient()
  } catch {
    // IndexedDB unavailable: there is nothing persisted either.
  }
}

/**
 * The logout button, once confirmed: this user's unsent changes and drafts
 * are lost. Storage errors are ignored: what can't be read can't be shown.
 */
export async function clearOfflineDataForLogout(userId: string): Promise<void> {
  await clearUnsent(userId, { outbox, drafts })
  await clearQueryCache()
}

/** Re-reads the entries (another tab may have written) and flushes. */
function refresh() {
  void outbox
    .reload()
    .then(() => outbox.flush())
    .catch(() => undefined)
}

/** Starts the triggers. Returns the function that stops them. */
export function startSync(): () => void {
  let lastUser = currentUserId()
  let lastStatus = authStore.getState().status
  if (lastStatus === 'signed_out') void clearQueryCache()

  const retryTimer = createRetryTimer({
    run: refresh,
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (id) => window.clearTimeout(id),
  })
  const stopFlushed = outbox.onFlushed(() => {
    retryTimer.update(
      navigator.onLine &&
        currentUserId() !== null &&
        retryWaiting(outbox.getSnapshot()),
    )
  })

  const stopAuth = authStore.subscribe(() => {
    const { status } = authStore.getState()
    const user = currentUserId()
    const signedOutNow = status === 'signed_out' && lastStatus !== 'signed_out'
    const switchedUser = lastUser !== null && user !== null && user !== lastUser
    lastStatus = status
    if (signedOutNow || switchedUser) void clearQueryCache()
    if (user !== lastUser) {
      lastUser = user
      retryTimer.cancel()
      refresh()
    }
  })

  const onVisible = () => {
    if (document.visibilityState === 'visible') refresh()
  }
  const onOffline = () => retryTimer.cancel()

  window.addEventListener('focus', refresh)
  window.addEventListener('online', refresh)
  window.addEventListener('offline', onOffline)
  document.addEventListener('visibilitychange', onVisible)
  refresh()

  return () => {
    stopAuth()
    stopFlushed()
    retryTimer.cancel()
    window.removeEventListener('focus', refresh)
    window.removeEventListener('online', refresh)
    window.removeEventListener('offline', onOffline)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
