import { useCallback, useEffect, useRef, useState } from 'react'

import { drafts } from '@/features/sync/sync'
import type { DraftKind } from '@/lib/offline/drafts'

type State<T> = {
  key: string
  value: T | null
  /** The stored draft could not be read: never overwrite it. */
  readFailed: boolean
}

/**
 * One device draft (Dexie `drafts`): the check-in of a week (kind
 * `checkin`, key = its Monday) or the unsaved measurements of a date (kind
 * `measurements`, key = the date). Loaded when the key opens, saved on
 * every change, deleted with null. Saves run one after another, so the
 * last change is the one kept; leaving the screen keeps it.
 *
 * - A save that fails (storage full or unavailable) never rejects:
 *   `failed` turns true, so the screen can say the draft is not kept on
 *   this phone, and the value stays in memory.
 * - A read that fails also sets `failed`, and the screen then works in
 *   memory only: a draft that couldn't be read is never overwritten.
 * - `update` before the draft has loaded does nothing (the screens show
 *   their form only once `loaded`).
 * - `update` from a key that is no longer open (a save that finished after
 *   a switch of week or date) changes that key's stored draft from its
 *   stored value, and leaves the open key's state alone.
 */
export function useDeviceDraft<T>(
  userId: string,
  kind: DraftKind,
  key: string,
) {
  const id = `${userId}|${kind}|${key}`
  const [state, setState] = useState<State<T> | null>(null)
  const [failed, setFailed] = useState(false)
  const latest = useRef<State<T> | null>(null)
  const openId = useRef(id)
  const chain = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    openId.current = id
    if (userId === '') return
    let cancelled = false
    // After any save still running, so a quick switch reads its result.
    void chain.current
      .then(() => drafts.getDraft<T>(userId, kind, key))
      .then(
        (value) => ({ value: value ?? null, readFailed: false }),
        () => ({ value: null, readFailed: true }),
      )
      .then(({ value, readFailed }) => {
        if (cancelled) return
        const loaded = { key: id, value, readFailed }
        latest.current = loaded
        setState(loaded)
        if (readFailed) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [id, userId, kind, key])

  const persist = useCallback(
    (write: () => Promise<unknown>): Promise<boolean> => {
      const result = chain.current.then(write).then(
        () => {
          setFailed(false)
          return true
        },
        () => {
          setFailed(true)
          return false
        },
      )
      chain.current = result
      return result
    },
    [],
  )

  /**
   * Replaces the draft with what `next` returns from the latest value
   * (not the last render's). Resolves false when it could not be stored.
   */
  const update = useCallback(
    (next: (current: T | null) => T | null): Promise<boolean> => {
      const store = (value: T | null) =>
        value === null
          ? drafts.deleteDraft(userId, kind, key)
          : drafts.saveDraft(userId, kind, key, value)

      if (openId.current !== id) {
        // A late update for a key the screen has left: read-modify-write
        // its stored draft, in order with the other saves.
        return persist(async () => {
          const stored = (await drafts.getDraft<T>(userId, kind, key)) ?? null
          await store(next(stored))
        })
      }
      const current = latest.current
      if (current?.key !== id) return Promise.resolve(false)
      const value = next(current.value)
      latest.current = { ...current, value }
      setState(latest.current)
      if (current.readFailed) {
        setFailed(true)
        return Promise.resolve(false)
      }
      return persist(() => store(value))
    },
    [id, userId, kind, key, persist],
  )

  const loaded = state !== null && state.key === id
  return { loaded, draft: loaded ? state.value : null, failed, update }
}
