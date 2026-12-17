import { outbox } from '@/features/sync/sync'

import type { SessionRow, SetLogRow } from './logs-cache'
import {
  sessionChange,
  sessionIdFor,
  setChange,
  setDelete,
  type SessionFields,
  type SetFields,
} from './training-writes'
import { localDateString } from './weeks'

// The session screen's writes, all through the outbox (CLAUDE.md
// "Offline"). The session row is created by the first write (a set, the
// note, or "finish"), with today's local date as performed_on.

export type SessionTarget = {
  userId: string
  dayId: string
  week: number
  /** The session as shown (server data + pending entries), or null. */
  session: SessionRow | null
}

async function ensureSession(target: SessionTarget): Promise<string> {
  if (target.session) return target.session.id
  const sessionId = await sessionIdFor(target.dayId, target.week)
  await outbox.enqueue(
    sessionChange({
      ...target,
      sessionId,
      performedOn: localDateString(new Date()),
      fields: {},
    }),
  )
  return sessionId
}

export async function saveSessionFields(
  target: SessionTarget,
  fields: SessionFields,
): Promise<void> {
  const sessionId =
    target.session?.id ?? (await sessionIdFor(target.dayId, target.week))
  await outbox.enqueue(
    sessionChange({
      ...target,
      sessionId,
      performedOn: target.session?.performed_on ?? localDateString(new Date()),
      fields,
    }),
  )
}

export async function saveSetFields(
  target: SessionTarget & {
    dayExerciseId: string
    setNumber: number
    existing: SetLogRow | null
  },
  fields: SetFields,
): Promise<void> {
  const sessionId = await ensureSession(target)
  await outbox.enqueue(
    setChange({
      ...target,
      sessionId,
      setId: target.existing?.id ?? crypto.randomUUID(),
      fields,
    }),
  )
}

/** Removes a logged extra set. */
export async function removeSet(
  target: SessionTarget & { dayExerciseId: string; setNumber: number },
): Promise<void> {
  if (!target.session) return
  await outbox.enqueue(setDelete({ ...target, sessionId: target.session.id }))
}
