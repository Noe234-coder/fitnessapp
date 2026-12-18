import { describe, expect, it } from 'vitest'

import {
  sessionChange,
  sessionIdFor,
  setChange,
  setDelete,
  TRAINING_SESSION_NAMESPACE,
} from './training-writes'

const target = {
  userId: 'a1',
  dayId: '00000000-0000-0000-0000-00000000b121',
  week: 3,
  sessionId: 'session-id',
}

describe('sessionIdFor', () => {
  it('is the UUID v5 of "<day>/<week>" in the fixed namespace', async () => {
    expect(TRAINING_SESSION_NAMESPACE).toBe(
      '86df1555-2254-4943-bcec-2f2e9dc20694',
    )
    await expect(sessionIdFor(target.dayId, 3)).resolves.toBe(
      '3e220f87-094b-5d8f-83d7-e99e614ac6a4',
    )
    await expect(sessionIdFor(target.dayId, 4)).resolves.not.toBe(
      '3e220f87-094b-5d8f-83d7-e99e614ac6a4',
    )
  })
})

describe('sessionChange', () => {
  it('upserts on (training_day_id, program_week) with the given date', () => {
    const change = sessionChange({
      ...target,
      performedOn: '2026-12-01',
      fields: { notes: 'Bien' },
    })
    expect(change).toEqual({
      userId: 'a1',
      table: 'training_sessions',
      key: { training_day_id: target.dayId, program_week: 3 },
      op: 'upsert',
      patch: {
        id: 'session-id',
        athlete_id: 'a1',
        performed_on: '2026-12-01',
        notes: 'Bien',
      },
      group: 'session-id',
      context: {
        kind: 'session',
        trainingDayId: target.dayId,
        programWeek: 3,
      },
    })
    expect(change.patch).not.toHaveProperty('updated_at')
  })
})

describe('setChange and setDelete', () => {
  const set = { ...target, dayExerciseId: 'de-1', setNumber: 2 }

  it('upserts on the natural key with the changed fields only', () => {
    const change = setChange({ ...set, fields: { reps: 11.5 } })
    expect(change.key).toEqual({
      training_session_id: 'session-id',
      day_exercise_id: 'de-1',
      set_number: 2,
    })
    // No id: the server creates it, and the row is known by its key.
    expect(change.patch).toEqual({
      athlete_id: 'a1',
      training_day_id: target.dayId,
      reps: 11.5,
    })
    expect(change.group).toBe('session-id')
  })

  it('deletes by the natural key', () => {
    expect(setDelete(set)).toMatchObject({
      op: 'delete',
      patch: {},
      key: {
        training_session_id: 'session-id',
        day_exercise_id: 'de-1',
        set_number: 2,
      },
    })
  })
})
