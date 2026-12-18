import type { Outbox } from '@/lib/offline/outbox'
import { rowKey, type OutboxChange } from '@/lib/offline/outbox-rules'

import { isLoggedSet } from './day-status'
import type { SessionRow, SetLogRow } from './logs-cache'
import {
  sessionChange,
  sessionIdFor,
  setChange,
  setDelete,
  type SessionFields,
  type SetFields,
} from './training-writes'

// The session screen's writes, all through the outbox (CLAUDE.md
// "Offline"). The session row is created by the first write (a set, the
// note, or "finish"), with today's local date as performed_on. A set whose
// reps, kg and note are all cleared is deleted.
//
// The screen calls these without waiting, so they run one after another in
// call order: a set removed right after it was typed is deleted after its
// save, never before. Each one also reads the row's pending entry when it
// runs, which the screen may not have drawn yet.

export type SessionTarget = {
  userId: string
  dayId: string
  week: number
  /** The session as shown (server data + pending entries), or null. */
  session: SessionRow | null
}

export type SetTarget = SessionTarget & {
  dayExerciseId: string
  setNumber: number
  /** The set as shown, or null. */
  existing: SetLogRow | null
}

export type SessionWritesDeps = {
  outbox: Pick<Outbox, 'enqueue' | 'getSnapshot'>
  /** Today's local date, YYYY-MM-DD. */
  today(): string
  /** A new random id for a set row. */
  newSetId(): string
}

type SetValues = {
  reps: number | null
  weight_kg: number | null
  note: string | null
}

const EMPTY_SET: SetValues = { reps: null, weight_kg: null, note: null }

/** The set fields a pending upsert's patch holds. */
function pickSetFields(patch: Record<string, unknown>): Partial<SetValues> {
  return Object.fromEntries(
    Object.entries(patch).filter(([column]) => column in EMPTY_SET),
  )
}

export function createSessionWrites(deps: SessionWritesDeps) {
  const { outbox } = deps
  let chain: Promise<unknown> = Promise.resolve()

  function inOrder(run: () => Promise<void>): Promise<void> {
    const result = chain.then(run)
    chain = result.catch(() => undefined)
    return result
  }

  function pendingEntry(change: OutboxChange) {
    const key = rowKey(change.table, change.key)
    return outbox.getSnapshot().find((entry) => entry.rowKey === key)
  }

  async function sessionIdOf(target: SessionTarget): Promise<string> {
    return target.session?.id ?? sessionIdFor(target.dayId, target.week)
  }

  /** The session's date: known, pending, or today for a new session. */
  function performedOn(target: SessionTarget, sessionId: string): string {
    if (target.session) return target.session.performed_on
    const pending = pendingEntry(
      sessionChange({
        ...target,
        sessionId,
        performedOn: '',
        fields: {},
      }),
    )
    const date = pending?.op === 'upsert' && pending.patch.performed_on
    return typeof date === 'string' ? date : deps.today()
  }

  async function ensureSession(target: SessionTarget): Promise<string> {
    const sessionId = await sessionIdOf(target)
    if (target.session) return sessionId
    const change = sessionChange({
      ...target,
      sessionId,
      performedOn: deps.today(),
      fields: {},
    })
    if (pendingEntry(change)?.op !== 'upsert') await outbox.enqueue(change)
    return sessionId
  }

  return {
    saveSessionFields(
      target: SessionTarget,
      fields: SessionFields,
    ): Promise<void> {
      return inOrder(async () => {
        const sessionId = await sessionIdOf(target)
        await outbox.enqueue(
          sessionChange({
            ...target,
            sessionId,
            performedOn: performedOn(target, sessionId),
            fields,
          }),
        )
      })
    },

    saveSetFields(target: SetTarget, fields: SetFields): Promise<void> {
      return inOrder(async () => {
        const deletion = setDelete({
          ...target,
          sessionId: await sessionIdOf(target),
        })
        const pending = pendingEntry(deletion)
        const shown =
          pending?.op === 'delete'
            ? EMPTY_SET
            : {
                reps: target.existing?.reps ?? null,
                weight_kg: target.existing?.weight_kg ?? null,
                note: target.existing?.note ?? null,
                ...pickSetFields(pending?.patch ?? {}),
              }
        if (!isLoggedSet({ ...shown, ...fields })) {
          if (target.existing || pending) await outbox.enqueue(deletion)
          return
        }
        const sessionId = await ensureSession(target)
        const pendingId =
          pending?.op === 'upsert' && typeof pending.patch.id === 'string'
            ? pending.patch.id
            : null
        await outbox.enqueue(
          setChange({
            ...target,
            sessionId,
            setId: target.existing?.id ?? pendingId ?? deps.newSetId(),
            fields,
          }),
        )
      })
    },

    /** Removes an extra set, saved or still on its way to the outbox. */
    removeSet(target: SetTarget): Promise<void> {
      return inOrder(async () => {
        const sessionId = await sessionIdOf(target)
        const change = setDelete({ ...target, sessionId })
        if (target.existing || pendingEntry(change)) {
          await outbox.enqueue(change)
        }
      })
    },
  }
}

export type SessionWrites = ReturnType<typeof createSessionWrites>
