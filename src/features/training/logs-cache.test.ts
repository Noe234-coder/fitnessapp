import { describe, expect, it } from 'vitest'

import { mergeChange, type OutboxEntry } from '@/lib/offline/outbox-rules'

import {
  applySentEntry,
  overlayLogs,
  type LogsData,
  type SetLogRow,
} from './logs-cache'
import { setChange, setDelete } from './training-writes'

const base = {
  userId: 'a1',
  dayId: 'day-1',
  week: 2,
  sessionId: 'session-2',
  dayExerciseId: 'de-1',
}

function entry(change: Parameters<typeof mergeChange>[1]): OutboxEntry {
  return { ...mergeChange(undefined, change, { id: 'e', now: 1 }), seq: 1 }
}

const set1: SetLogRow = {
  id: 'set-1',
  training_session_id: 'session-2',
  training_day_id: 'day-1',
  day_exercise_id: 'de-1',
  set_number: 1,
  reps: 8,
  weight_kg: 60,
  note: null,
}

const data: LogsData = {
  mesocycleId: 'm1',
  dayIds: ['day-1'],
  sessions: [],
  setLogs: [set1],
}

describe('overlayLogs', () => {
  it("applies this block's pending entries only", () => {
    const mine = entry(
      setChange({ ...base, setNumber: 1, setId: 'x', fields: { reps: 11.5 } }),
    )
    const other = entry(
      setChange({
        ...base,
        dayId: 'day-9',
        setNumber: 1,
        setId: 'y',
        fields: { reps: 3 },
      }),
    )
    const result = overlayLogs(data, [mine, other])
    expect(result.setLogs).toHaveLength(1)
    expect(result.setLogs[0]?.reps).toBe(11.5)
    expect(result.setLogs[0]?.weight_kg).toBe(60)
  })

  it('returns the same data when nothing is pending', () => {
    expect(overlayLogs(data, [])).toBe(data)
  })
})

describe('applySentEntry', () => {
  it('writes the returned row, without extra columns', () => {
    const sent = entry(
      setChange({ ...base, setNumber: 1, setId: 'x', fields: { reps: 9 } }),
    )
    const result = applySentEntry(data, sent, {
      ...set1,
      reps: 9,
      athlete_id: 'a1',
      updated_at: '2026-12-17T10:00:00Z',
    })
    expect(result.setLogs).toEqual([{ ...set1, reps: 9 }])
  })

  it('removes a deleted set', () => {
    const sent = entry(setDelete({ ...base, setNumber: 1 }))
    expect(applySentEntry(data, sent, null).setLogs).toEqual([])
  })

  it("ignores another block's entries", () => {
    const sent = entry(
      setChange({
        ...base,
        dayId: 'day-9',
        setNumber: 1,
        setId: 'x',
        fields: { reps: 9 },
      }),
    )
    expect(applySentEntry(data, sent, { ...set1, reps: 9 })).toBe(data)
  })
})
