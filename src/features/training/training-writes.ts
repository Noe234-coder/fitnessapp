import type { OutboxChange, OutboxContext } from '@/lib/offline/outbox-rules'
import { uuidV5 } from '@/lib/offline/uuid-v5'

// The outbox changes of the session screen (spec "Day / session screen",
// D12). Each upsert carries the natural key, the fields an insert needs (the
// ownership columns, identical on every write of the row; the session's
// UUID v5 id), and the changed fields only. A set log has no client id: the
// server creates it and the row is known by its natural key. Never
// updated_at.

/**
 * The namespace of training session ids: a session's id is the UUID v5 of
 * `${training_day_id}/${program_week}` in it (D12), so two devices create
 * the same session. Never change it: existing ids depend on it.
 */
export const TRAINING_SESSION_NAMESPACE = '86df1555-2254-4943-bcec-2f2e9dc20694'

export function sessionIdFor(
  trainingDayId: string,
  programWeek: number,
): Promise<string> {
  return uuidV5(`${trainingDayId}/${programWeek}`, TRAINING_SESSION_NAMESPACE)
}

type SessionTarget = {
  userId: string
  dayId: string
  week: number
  sessionId: string
}

export type SessionFields = {
  completed_at?: string | null
  notes?: string | null
}

export type SetFields = {
  reps?: number | null
  weight_kg?: number | null
  note?: string | null
}

function context(target: SessionTarget): OutboxContext {
  return {
    kind: 'session',
    trainingDayId: target.dayId,
    programWeek: target.week,
  }
}

/**
 * An upsert of the session. `performedOn` is the session's known date, or
 * today's local date when the session is new: re-sending a known date keeps
 * an old session's date when its note is edited days later.
 */
export function sessionChange(
  target: SessionTarget & { performedOn: string; fields: SessionFields },
): OutboxChange {
  return {
    userId: target.userId,
    table: 'training_sessions',
    key: { training_day_id: target.dayId, program_week: target.week },
    op: 'upsert',
    patch: {
      id: target.sessionId,
      athlete_id: target.userId,
      performed_on: target.performedOn,
      ...target.fields,
    },
    group: target.sessionId,
    context: context(target),
  }
}

type SetTarget = SessionTarget & { dayExerciseId: string; setNumber: number }

function setKey(target: SetTarget) {
  return {
    training_session_id: target.sessionId,
    day_exercise_id: target.dayExerciseId,
    set_number: target.setNumber,
  }
}

/** An upsert of one set, by natural key (no id: the server creates it). */
export function setChange(
  target: SetTarget & { fields: SetFields },
): OutboxChange {
  return {
    userId: target.userId,
    table: 'set_logs',
    key: setKey(target),
    op: 'upsert',
    patch: {
      athlete_id: target.userId,
      training_day_id: target.dayId,
      ...target.fields,
    },
    group: target.sessionId,
    context: context(target),
  }
}

/** A delete of one set, by natural key (an extra set removed). */
export function setDelete(target: SetTarget): OutboxChange {
  return {
    userId: target.userId,
    table: 'set_logs',
    key: setKey(target),
    op: 'delete',
    patch: {},
    group: target.sessionId,
    context: context(target),
  }
}
