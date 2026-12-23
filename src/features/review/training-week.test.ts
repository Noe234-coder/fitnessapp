import { describe, expect, it } from 'vitest'

import { exerciseRows } from './training-week'

const prescribed = (setNumber: number) => ({
  id: `ps${setNumber}`,
  set_number: setNumber,
  target_reps_min: 6,
  target_reps_max: 8,
  is_per_side: false,
  target_effort: 'rir',
  target_rir_min: 1,
  target_rir_max: 2,
  technique: null,
  notes: null,
})

const dayExercise = {
  id: 'de1',
  exercise_prescriptions: [
    { id: 'v1', from_week: 1, prescribed_sets: [prescribed(1), prescribed(2)] },
    { id: 'v3', from_week: 3, prescribed_sets: [prescribed(1)] },
  ],
}

const sessions = [
  { id: 's1', training_day_id: 'd1', program_week: 1 },
  { id: 's2', training_day_id: 'd1', program_week: 2 },
]

const setLog = (
  id: string,
  session: string,
  setNumber: number,
  reps: number | null,
  kg: number | null,
) => ({
  id,
  training_session_id: session,
  day_exercise_id: 'de1',
  set_number: setNumber,
  reps,
  weight_kg: kg,
  note: null,
})

describe('exerciseRows', () => {
  it('pairs the week targets with the logged sets and last week', () => {
    const rows = exerciseRows({
      dayExercise,
      week: 2,
      sessionId: 's2',
      sessions,
      setLogs: [
        setLog('l1', 's1', 1, 8, 60),
        setLog('l2', 's1', 2, 7, 60),
        setLog('l3', 's2', 1, 8, 62.5),
      ],
    })
    expect(rows.map((row) => row.setNumber)).toEqual([1, 2])
    expect(rows[0]?.prescribed?.id).toBe('ps1')
    expect(rows[0]?.logged?.id).toBe('l3')
    expect(rows[0]?.last).toEqual({ week: 1, reps: 8, weight_kg: 60 })
    expect(rows[1]?.logged).toBeNull()
    expect(rows[1]?.last).toEqual({ week: 1, reps: 7, weight_kg: 60 })
  })

  it('adds the extra sets the athlete logged beyond the targets', () => {
    const rows = exerciseRows({
      dayExercise,
      week: 3,
      sessionId: 's3',
      sessions: [
        ...sessions,
        { id: 's3', training_day_id: 'd1', program_week: 3 },
      ],
      setLogs: [setLog('l9', 's3', 3, 10, 40)],
    })
    expect(
      rows.map((row) => [row.setNumber, row.prescribed?.id ?? null]),
    ).toEqual([
      [1, 'ps1'],
      [2, null],
      [3, null],
    ])
    expect(rows[2]?.logged?.id).toBe('l9')
  })

  it('has only targets without a session', () => {
    const rows = exerciseRows({
      dayExercise,
      week: 1,
      sessionId: null,
      sessions: [],
      setLogs: [],
    })
    expect(rows.map((row) => row.logged)).toEqual([null, null])
  })
})
