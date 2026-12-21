import { describe, expect, it } from 'vitest'

import { createMemoryOutboxStorage } from '@/lib/offline/memory-storage'
import { createOutbox } from '@/lib/offline/outbox'

import type { SessionRow, SetLogRow } from './logs-cache'
import { createSessionWrites, type SessionTarget } from './session-writes'
import { sessionIdFor } from './training-writes'

function harness() {
  let ids = 0
  const outbox = createOutbox({
    storage: createMemoryOutboxStorage(),
    send: async () => ({ ok: true, row: null }),
    // Offline: every change stays in the outbox, to be inspected.
    isOnline: () => false,
    currentUserId: () => 'a1',
    now: () => 1000,
    newId: () => `entry-${++ids}`,
  })
  const writes = createSessionWrites({
    outbox,
    today: () => '2026-12-18',
  })
  return { outbox, writes }
}

const noSession: SessionTarget = {
  userId: 'a1',
  dayId: 'day-1',
  week: 2,
  session: null,
}

function setTarget(
  target: SessionTarget,
  setNumber: number,
  existing: SetLogRow | null = null,
) {
  return { ...target, dayExerciseId: 'de-1', setNumber, existing }
}

describe('createSessionWrites', () => {
  it('creates the session with today as performed_on, then the set', async () => {
    const h = harness()
    await h.writes.saveSetFields(setTarget(noSession, 1), { reps: 8 })
    const entries = h.outbox.getSnapshot()
    expect(entries.map((entry) => [entry.table, entry.op])).toEqual([
      ['training_sessions', 'upsert'],
      ['set_logs', 'upsert'],
    ])
    expect(entries[0]?.patch).toMatchObject({ performed_on: '2026-12-18' })
    expect(entries[1]?.patch).toMatchObject({ reps: 8 })
  })

  it("keeps a known session's performed_on", async () => {
    const h = harness()
    const session: SessionRow = {
      id: await sessionIdFor('day-1', 2),
      training_day_id: 'day-1',
      program_week: 2,
      performed_on: '2026-12-09',
      completed_at: null,
      notes: null,
    }
    await h.writes.saveSessionFields({ ...noSession, session }, { notes: 'x' })
    expect(h.outbox.getSnapshot()[0]?.patch).toMatchObject({
      performed_on: '2026-12-09',
      notes: 'x',
    })
  })

  it('removes a set typed just before, with one tap', async () => {
    const h = harness()
    // The save is still on its way when the row is removed: the screen
    // has not shown the new row yet (existing is null).
    const saving = h.writes.saveSetFields(setTarget(noSession, 4), {
      reps: 8,
    })
    const removing = h.writes.removeSet(setTarget(noSession, 4))
    await Promise.all([saving, removing])
    const sets = h.outbox
      .getSnapshot()
      .filter((entry) => entry.table === 'set_logs')
    expect(sets).toHaveLength(1)
    expect(sets[0]?.op).toBe('delete')
  })

  it('removes a logged set', async () => {
    const h = harness()
    const sessionId = await sessionIdFor('day-1', 2)
    const session: SessionRow = {
      id: sessionId,
      training_day_id: 'day-1',
      program_week: 2,
      performed_on: '2026-12-09',
      completed_at: null,
      notes: null,
    }
    const row: SetLogRow = {
      training_session_id: sessionId,
      training_day_id: 'day-1',
      day_exercise_id: 'de-1',
      set_number: 4,
      reps: 8,
      weight_kg: null,
      note: null,
    }
    await h.writes.removeSet(setTarget({ ...noSession, session }, 4, row))
    expect(h.outbox.getSnapshot().map((entry) => entry.op)).toEqual(['delete'])
  })

  it('sends nothing when removing a set that was never saved', async () => {
    const h = harness()
    await h.writes.removeSet(setTarget(noSession, 4))
    expect(h.outbox.getSnapshot()).toEqual([])
  })

  it('deletes a set whose reps, kg and note are all cleared', async () => {
    const h = harness()
    const sessionId = await sessionIdFor('day-1', 2)
    const session: SessionRow = {
      id: sessionId,
      training_day_id: 'day-1',
      program_week: 2,
      performed_on: '2026-12-09',
      completed_at: null,
      notes: null,
    }
    const row: SetLogRow = {
      training_session_id: sessionId,
      training_day_id: 'day-1',
      day_exercise_id: 'de-1',
      set_number: 1,
      reps: 8,
      weight_kg: 60,
      note: null,
    }
    const target = { ...noSession, session }
    await h.writes.saveSetFields(setTarget(target, 1, row), { reps: null })
    expect(h.outbox.getSnapshot()[0]).toMatchObject({
      op: 'upsert',
      patch: { reps: null },
    })
    // The screen now shows reps cleared; clearing kg empties the set.
    await h.writes.saveSetFields(setTarget(target, 1, { ...row, reps: null }), {
      weight_kg: null,
    })
    expect(h.outbox.getSnapshot().map((entry) => entry.op)).toEqual(['delete'])
  })

  it('deletes a set cleared before the screen showed its first save', async () => {
    const h = harness()
    const first = h.writes.saveSetFields(setTarget(noSession, 1), { reps: 8 })
    const second = h.writes.saveSetFields(setTarget(noSession, 1), {
      reps: null,
    })
    await Promise.all([first, second])
    const sets = h.outbox
      .getSnapshot()
      .filter((entry) => entry.table === 'set_logs')
    expect(sets.map((entry) => entry.op)).toEqual(['delete'])
  })

  it('saves nothing when an empty set stays empty', async () => {
    const h = harness()
    await h.writes.saveSetFields(setTarget(noSession, 1), { note: null })
    expect(h.outbox.getSnapshot()).toEqual([])
  })

  it('sends no set id: two saves of a new set are one upsert by key', async () => {
    const h = harness()
    await h.writes.saveSetFields(setTarget(noSession, 1), { reps: 8 })
    await h.writes.saveSetFields(setTarget(noSession, 1), { weight_kg: 60 })
    const sets = h.outbox
      .getSnapshot()
      .filter((entry) => entry.table === 'set_logs')
    expect(sets).toHaveLength(1)
    expect(sets[0]?.patch).toEqual({
      athlete_id: 'a1',
      training_day_id: 'day-1',
      reps: 8,
      weight_kg: 60,
    })
  })

  it('rejects a write that could not be stored, and goes on with the next', async () => {
    const h = harness()
    let calls = 0
    const writes = createSessionWrites({
      outbox: {
        getSnapshot: h.outbox.getSnapshot,
        enqueue: (change) => {
          // IndexedDB unavailable for the first write only.
          if (++calls === 1) return Promise.reject(new Error('storage'))
          return h.outbox.enqueue(change)
        },
      },
      today: () => '2026-12-18',
    })
    const first = writes.saveSetFields(setTarget(noSession, 1), { reps: 8 })
    const second = writes.saveSetFields(setTarget(noSession, 2), { reps: 8 })
    await expect(first).rejects.toThrow('storage')
    await expect(second).resolves.toBeUndefined()
  })
})
