import { describe, expect, it } from 'vitest'

import {
  applyOverlay,
  entriesOfGroup,
  errorGroups,
  isHeld,
  mergeChange,
  OUTBOX_TABLES,
  rowKey,
  standaloneChange,
  upsertPayload,
  withContextKind,
  type OutboxChange,
  type OutboxEntry,
} from './outbox-rules'

const CONTEXT = {
  kind: 'session',
  trainingDayId: 'day-1',
  programWeek: 3,
} as const

function setChange(
  setNumber: number,
  op: 'upsert' | 'delete',
  patch: Record<string, unknown> = {},
  session = 'session-1',
): OutboxChange {
  return {
    userId: 'a1',
    table: 'set_logs',
    key: {
      training_session_id: session,
      day_exercise_id: 'de-1',
      set_number: setNumber,
    },
    op,
    patch,
    group: session,
    context: CONTEXT,
  }
}

function sessionChange(
  patch: Record<string, unknown> = {},
  session = 'session-1',
): OutboxChange {
  return {
    userId: 'a1',
    table: 'training_sessions',
    key: { training_day_id: 'day-1', program_week: 3 },
    op: 'upsert',
    patch: { id: session, ...patch },
    group: session,
    context: CONTEXT,
  }
}

let nextSeq = 1
function stored(
  change: OutboxChange,
  extra: Partial<OutboxEntry> = {},
): OutboxEntry {
  const entry = mergeChange(undefined, change, {
    id: `entry-${nextSeq}`,
    now: 1000 + nextSeq,
  })
  return { ...entry, seq: nextSeq++, ...extra }
}

describe('rowKey', () => {
  it('is the table and the natural key values, in key order', () => {
    expect(rowKey('set_logs', setChange(2, 'upsert').key)).toBe(
      'set_logs:session-1|de-1|2',
    )
    expect(rowKey('training_sessions', sessionChange().key)).toBe(
      'training_sessions:day-1|3',
    )
  })
})

describe('mergeChange', () => {
  it('creates a pending entry for a new row', () => {
    const entry = mergeChange(undefined, setChange(1, 'upsert', { reps: 8 }), {
      id: 'e1',
      now: 5,
    })
    expect(entry).toMatchObject({
      id: 'e1',
      rowKey: 'set_logs:session-1|de-1|1',
      createdAt: 5,
      attempts: 0,
      lastError: null,
      status: 'pending',
      revision: 0,
      op: 'upsert',
      patch: { reps: 8 },
    })
  })

  it('merges two upserts, the later values winning, in place', () => {
    const existing = stored(setChange(1, 'upsert', { id: 's', reps: 8 }))
    const merged = mergeChange(
      existing,
      setChange(1, 'upsert', { id: 's', reps: 9, weight_kg: 60 }),
      { id: 'other', now: 99 },
    )
    expect(merged).toMatchObject({
      seq: existing.seq,
      id: existing.id,
      createdAt: existing.createdAt,
      revision: 1,
      op: 'upsert',
      patch: { id: 's', reps: 9, weight_kg: 60 },
    })
  })

  it('turns a pending upsert into a delete', () => {
    const existing = stored(setChange(4, 'upsert', { reps: 8 }))
    const merged = mergeChange(existing, setChange(4, 'delete'), {
      id: 'x',
      now: 0,
    })
    expect(merged).toMatchObject({ op: 'delete', patch: {}, revision: 1 })
  })

  it('resets the mutable fields when a deleted row is upserted again', () => {
    const existing = stored(setChange(4, 'delete'))
    const merged = mergeChange(
      existing,
      setChange(4, 'upsert', { id: 's', weight_kg: 50 }),
      { id: 'x', now: 0 },
    )
    expect(merged).toMatchObject({
      op: 'upsert',
      patch: { id: 's', reps: null, weight_kg: 50, note: null },
    })
  })

  it('leaves a pending delete as it is', () => {
    const existing = stored(setChange(4, 'delete'))
    expect(
      mergeChange(existing, setChange(4, 'delete'), { id: 'x', now: 0 }),
    ).toBe(existing)
  })

  it('keeps a failed entry failed', () => {
    const existing = stored(setChange(1, 'upsert', { reps: 8 }), {
      status: 'failed',
      lastError: 'rls',
    })
    const merged = mergeChange(existing, setChange(1, 'upsert', { reps: 9 }), {
      id: 'x',
      now: 0,
    })
    expect(merged).toMatchObject({ status: 'failed', lastError: 'rls' })
  })
})

describe('isHeld and errorGroups', () => {
  it('holds the sets of a session whose entry failed', () => {
    const session = stored(sessionChange(), {
      status: 'failed',
      lastError: 'rls',
    })
    const set1 = stored(setChange(1, 'upsert', { reps: 8 }))
    const set2 = stored(setChange(2, 'upsert', { reps: 8 }))
    const other = stored(setChange(1, 'upsert', { reps: 8 }, 'session-2'))
    const entries = [session, set1, set2, other]
    expect(isHeld(set1, entries)).toBe(true)
    expect(isHeld(other, entries)).toBe(false)
    expect(isHeld(session, entries)).toBe(false)

    const groups = errorGroups(entries)
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({
      key: 'group:session-1',
      context: CONTEXT,
      reason: 'rls',
    })
    expect(groups[0]?.entries).toEqual([session, set1, set2])
    expect(entriesOfGroup('group:session-1', entries)).toEqual([
      session,
      set1,
      set2,
    ])
  })

  it('does not hold the sets of a pending session', () => {
    const session = stored(sessionChange())
    const set1 = stored(setChange(1, 'upsert', { reps: 8 }))
    expect(isHeld(set1, [session, set1])).toBe(false)
    expect(errorGroups([session, set1])).toEqual([])
  })

  it('makes a lone failed set a group of its own', () => {
    const set1 = stored(setChange(1, 'upsert', { reps: 8 }), {
      status: 'failed',
      lastError: 'constraint',
    })
    const set2 = stored(setChange(2, 'upsert', { reps: 8 }))
    const groups = errorGroups([set1, set2])
    expect(groups).toEqual([
      {
        key: `entry:${set1.id}`,
        context: CONTEXT,
        entries: [set1],
        reason: 'constraint',
      },
    ])
    expect(entriesOfGroup(`entry:${set1.id}`, [set1, set2])).toEqual([set1])
  })
})

describe('applyOverlay', () => {
  type SetRow = {
    id: string
    training_session_id: string
    day_exercise_id: string
    set_number: number
    reps: number | null
    weight_kg: number | null
    note: string | null
  }
  const row = (setNumber: number, reps: number): SetRow => ({
    id: `row-${setNumber}`,
    training_session_id: 'session-1',
    day_exercise_id: 'de-1',
    set_number: setNumber,
    reps,
    weight_kg: 60,
    note: null,
  })

  it('updates an existing row with the pending fields only', () => {
    const rows = [row(1, 8), row(2, 8)]
    const result = applyOverlay(
      rows,
      [stored(setChange(2, 'upsert', { reps: 11.5 }))],
      'set_logs',
    )
    expect(result).toEqual([row(1, 8), { ...row(2, 8), reps: 11.5 }])
    expect(rows[1]?.reps).toBe(8)
  })

  it('adds a row that the server does not have yet', () => {
    const result = applyOverlay(
      [row(1, 8)],
      [stored(setChange(3, 'upsert', { id: 'new', weight_kg: 50 }))],
      'set_logs',
    )
    expect(result[1]).toEqual({
      id: 'new',
      training_session_id: 'session-1',
      day_exercise_id: 'de-1',
      set_number: 3,
      reps: null,
      weight_kg: 50,
      note: null,
    })
  })

  it('removes a deleted row and ignores other tables', () => {
    const result = applyOverlay(
      [row(1, 8), row(4, 6)],
      [stored(setChange(4, 'delete')), stored(sessionChange())],
      'set_logs',
    )
    expect(result).toEqual([row(1, 8)])
  })
})

describe('the wave 2 tables', () => {
  function dailyChange(
    patch: Record<string, unknown>,
    date = '2026-12-12',
  ): OutboxChange {
    return standaloneChange({
      userId: 'a1',
      table: 'daily_metrics',
      key: { athlete_id: 'a1', recorded_on: date },
      op: 'upsert',
      patch,
      context: { kind: 'daily', date },
    })
  }

  it('groups a row with no parent by its own row key', () => {
    expect(dailyChange({ steps: 9000 }).group).toBe(
      'daily_metrics:a1|2026-12-12',
    )
    const meal = standaloneChange({
      userId: 'a1',
      table: 'meal_logs',
      key: { athlete_id: 'a1', meal_id: 'm1', logged_on: '2026-12-12' },
      op: 'delete',
      patch: {},
      context: { kind: 'meals', date: '2026-12-12' },
    })
    expect(meal.group).toBe('meal_logs:a1|m1|2026-12-12')
  })

  it('never holds such a row, and a failure of it is a group of its own', () => {
    const failed = stored(dailyChange({ steps: 1 }), {
      status: 'failed',
      lastError: 'constraint',
    })
    const other = stored(dailyChange({ steps: 2 }, '2026-12-13'))
    expect(isHeld(other, [failed, other])).toBe(false)
    expect(errorGroups([failed, other])).toEqual([
      {
        key: `entry:${failed.id}`,
        context: { kind: 'daily', date: '2026-12-12' },
        entries: [failed],
        reason: 'constraint',
      },
    ])
  })

  it('adds a new daily row with its unset fields null', () => {
    const result = applyOverlay(
      [],
      [stored(dailyChange({ steps: 9000 }))],
      'daily_metrics',
    )
    expect(result).toEqual([
      {
        athlete_id: 'a1',
        recorded_on: '2026-12-12',
        fasted_weight_kg: null,
        steps: 9000,
        sleep_minutes: null,
        stress: null,
      },
    ])
  })

  it('lists every check-in answer and measurement site', () => {
    expect(OUTBOX_TABLES.weekly_checkins.mutable).toHaveLength(13)
    expect(OUTBOX_TABLES.body_measurements.mutable).toHaveLength(12)
    expect(OUTBOX_TABLES.weekly_checkins.key).toEqual([
      'athlete_id',
      'week_starts_on',
    ])
    expect(OUTBOX_TABLES.body_measurements.key).toEqual([
      'athlete_id',
      'measured_on',
    ])
  })
})

describe('withContextKind', () => {
  it("tags a step 8 entry's context as a session", () => {
    const legacy = {
      ...stored(setChange(1, 'upsert', { reps: 8 })),
      context: { trainingDayId: 'day-1', programWeek: 3 },
    } as unknown as OutboxEntry
    expect(withContextKind(legacy).context).toEqual(CONTEXT)
  })

  it('leaves an entry without a context as it is', () => {
    const bare = {
      ...stored(setChange(1, 'upsert', { reps: 8 })),
      context: undefined,
    } as unknown as OutboxEntry
    expect(withContextKind(bare)).toBe(bare)
  })

  it('leaves a tagged context as it is', () => {
    const entry = stored(setChange(1, 'upsert', { reps: 8 }))
    expect(withContextKind(entry)).toBe(entry)
  })
})

describe('upsertPayload', () => {
  it("sends a session's id: it is the same on every device", () => {
    const entry = stored(sessionChange({ notes: 'x' }))
    expect(upsertPayload(entry)).toEqual({
      id: 'session-1',
      notes: 'x',
      training_day_id: 'day-1',
      program_week: 3,
    })
  })

  it("never sends a set log's id, even one stored by step 8", () => {
    const entry = stored(setChange(2, 'upsert', { id: 'old-v4', reps: 8 }))
    expect(upsertPayload(entry)).toEqual({
      reps: 8,
      training_session_id: 'session-1',
      day_exercise_id: 'de-1',
      set_number: 2,
    })
  })

  it('leaves the id of a new-table row to the server', () => {
    const entry = stored(
      standaloneChange({
        userId: 'a1',
        table: 'body_measurements',
        key: { athlete_id: 'a1', measured_on: '2026-12-12' },
        op: 'upsert',
        patch: { id: 'x', neck_cm: 38.5 },
        context: { kind: 'measurements', date: '2026-12-12' },
      }),
    )
    expect(upsertPayload(entry)).toEqual({
      neck_cm: 38.5,
      athlete_id: 'a1',
      measured_on: '2026-12-12',
    })
  })
})
