import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import { drafts } from '@/features/sync/sync'
import type { DraftKind } from '@/lib/offline/drafts'

/**
 * Every draft read and write of the app, one after another: a screen that
 * remounts for another key (the measurements form, per date) reads a key
 * only after the writes a former instance queued for it.
 */
let chain: Promise<unknown> = Promise.resolve()

/**
 * The hook instances showing each draft id. A read-modify-write (a late
 * update, possibly from a form instance that has since unmounted) tells
 * them to read the draft again: their load may have run before it.
 */
const openDrafts = new Map<string, Set<() => void>>()

function notifyRewritten(id: string): void {
  for (const reload of openDrafts.get(id) ?? []) reload()
}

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
 * - `update` before the open key's draft has loaded (a save that finished
 *   after a quick A → B → A switch; the screens show their form only once
 *   `loaded`, so it is never typing) read-modify-writes the stored draft,
 *   then reads it again, so the load in flight never brings back what the
 *   update removed.
 * - `update` from a key that is no longer open (a save that finished after
 *   a switch of week or date, or after the form unmounted) changes that
 *   key's stored draft from its stored value, and leaves the open key's
 *   state alone; an instance that shows that key again (a form remounted
 *   for it) reads it again.
 */
export function useDeviceDraft<T>(
  userId: string,
  kind: DraftKind,
  key: string,
) {
  const id = `${userId}|${kind}|${key}`
  const [state, setState] = useState<State<T> | null>(null)
  // Reset while rendering a new key (React's "adjust state on a prop
  // change"): a key opened again is not "loaded" from its old value.
  const [stateId, setStateId] = useState(id)
  if (stateId !== id) {
    setStateId(id)
    setState(null)
  }
  // The draft that could not be read or stored, by id: a late save for a
  // key the screen has left never sets or clears the open key's warning.
  const [failedId, setFailedId] = useState<string | null>(null)
  const latest = useRef<State<T> | null>(null)
  const openId = useRef(id)
  // Bumped to read the open key's draft again (see update).
  const [reloads, setReloads] = useState(0)

  useEffect(() => {
    const reload = () => setReloads((count) => count + 1)
    const set = openDrafts.get(id) ?? new Set()
    set.add(reload)
    openDrafts.set(id, set)
    return () => {
      set.delete(reload)
      if (set.size === 0) openDrafts.delete(id)
    }
  }, [id])

  // Layout effect: the open key changes in the commit, before any event
  // handler of the new render can run; '' once unmounted.
  useLayoutEffect(() => {
    openId.current = id
    // A key opened again must reload: its in-memory value may be older than
    // a late write made after the screen left it.
    latest.current = null
    return () => {
      openId.current = ''
    }
  }, [id])

  useEffect(() => {
    if (userId === '') return
    let cancelled = false
    // After any save still running, so a quick switch reads its result.
    void chain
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
        if (readFailed) setFailedId(id)
      })
    return () => {
      cancelled = true
    }
  }, [id, userId, kind, key, reloads])

  const persist = useCallback(
    (forId: string, write: () => Promise<unknown>): Promise<boolean> => {
      const result = chain.then(write).then(
        () => {
          setFailedId((current) => (current === forId ? null : current))
          return true
        },
        () => {
          setFailedId(forId)
          return false
        },
      )
      chain = result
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

      // A late update (the key was left, maybe by a form that has since
      // unmounted) or one before the open key has loaded: read-modify-write
      // the stored draft, in order with the other saves, then make every
      // instance showing that key read it again.
      const current = latest.current
      if (openId.current !== id || current?.key !== id) {
        return persist(id, async () => {
          const stored = (await drafts.getDraft<T>(userId, kind, key)) ?? null
          await store(next(stored))
        }).then((ok) => {
          notifyRewritten(id)
          return ok
        })
      }
      const value = next(current.value)
      latest.current = { ...current, value }
      setState(latest.current)
      if (current.readFailed) {
        setFailedId(id)
        return Promise.resolve(false)
      }
      return persist(id, () => store(value))
    },
    [id, userId, kind, key, persist],
  )

  const loaded = state !== null && state.key === id
  return {
    loaded,
    draft: loaded ? state.value : null,
    failed: failedId === id,
    update,
  }
}
