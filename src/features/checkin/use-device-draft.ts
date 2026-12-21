import { useCallback, useEffect, useRef, useState } from 'react'

import { drafts } from '@/features/sync/sync'
import type { DraftKind } from '@/lib/offline/drafts'

type State<T> = { key: string; value: T | null }

/**
 * One device draft (Dexie `drafts`): the check-in of a week (kind
 * `checkin`, key = its Monday) or the unsaved measurements of a date (kind
 * `measurements`, key = the date). Loaded when the key opens, saved on
 * every change, deleted with null. Saves run one after another, so the
 * last change is the one kept; leaving the screen keeps it. A save that
 * fails (storage full or unavailable) never rejects: `failed` turns true,
 * so the screen can say the draft is not kept on this phone, and the
 * screen keeps the value in memory.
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
  const chain = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    if (userId === '') return
    let cancelled = false
    // After any save still running, so a quick switch reads its result.
    void chain.current
      .then(() => drafts.getDraft<T>(userId, kind, key))
      .catch(() => undefined)
      .then((value) => {
        if (cancelled) return
        const loaded = { key: id, value: value ?? null }
        latest.current = loaded
        setState(loaded)
      })
    return () => {
      cancelled = true
    }
  }, [id, userId, kind, key])

  /**
   * Replaces the draft with what `next` returns from the latest value
   * (not the last render's). Resolves false when it could not be stored.
   */
  const update = useCallback(
    (next: (current: T | null) => T | null): Promise<boolean> => {
      const current = latest.current?.key === id ? latest.current.value : null
      const value = next(current)
      latest.current = { key: id, value }
      setState(latest.current)
      const save = chain.current.then(() =>
        value === null
          ? drafts.deleteDraft(userId, kind, key)
          : drafts.saveDraft(userId, kind, key, value),
      )
      const result = save.then(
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
    [id, userId, kind, key],
  )

  const loaded = state !== null && state.key === id
  return { loaded, draft: loaded ? state.value : null, failed, update }
}
