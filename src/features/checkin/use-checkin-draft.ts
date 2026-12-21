import { useCallback, useEffect, useRef, useState } from 'react'

import { drafts } from '@/features/sync/sync'

import type { CheckinDraft } from './checkin-answers'

type State = { key: string; draft: CheckinDraft | null }

/**
 * The device draft of one week's check-in (Dexie `drafts`, kind `checkin`,
 * key = the week Monday): loaded when the week opens, saved on every
 * change, deleted with null. Saves run one after another, so the last
 * change is the one kept. Leaving the screen keeps it.
 */
export function useCheckinDraft(userId: string, week: string) {
  const key = `${userId}|${week}`
  const [state, setState] = useState<State | null>(null)
  const chain = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    if (userId === '') return
    let cancelled = false
    // After any save still running, so a quick week switch reads its result.
    void chain.current
      .then(() => drafts.getDraft<CheckinDraft>(userId, 'checkin', week))
      .catch(() => undefined)
      .then((draft) => {
        if (!cancelled) setState({ key, draft: draft ?? null })
      })
    return () => {
      cancelled = true
    }
  }, [key, userId, week])

  const setDraft = useCallback(
    (draft: CheckinDraft | null): Promise<void> => {
      setState({ key, draft })
      const save = chain.current.then(() =>
        draft
          ? drafts.saveDraft(userId, 'checkin', week, draft)
          : drafts.deleteDraft(userId, 'checkin', week),
      )
      chain.current = save.catch(() => undefined)
      return save
    },
    [key, userId, week],
  )

  const loaded = state !== null && state.key === key
  return { loaded, draft: loaded ? state.draft : null, setDraft }
}
