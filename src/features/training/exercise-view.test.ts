import { describe, expect, it } from 'vitest'

import { exerciseImprovement, exerciseView } from './exercise-view'
import type { LogsData } from './logs-cache'
import type { DayExercise } from './training-api'

const prescribed = (set_number: number) => ({
  set_number,
  target_reps_min: 8,
  target_reps_max: 12,
})
const dayExercise = {
  id: 'e1',
  exercise_prescriptions: [
    { from_week: 1, prescribed_sets: [prescribed(1), prescribed(2)] },
    { from_week: 3, prescribed_sets: [prescribed(1)] },
  ],
} as unknown as DayExercise

const session = (id: string, program_week: number) => ({
  id,
  training_day_id: 'd1',
  program_week,
  performed_on: '2026-01-05',
  completed_at: null,
  notes: null,
})
const log = (
  training_session_id: string,
  set_number: number,
  reps: number | null,
  weight_kg: number | null,
  day_exercise_id = 'e1',
) => ({
  training_session_id,
  training_day_id: 'd1',
  day_exercise_id,
  set_number,
  reps,
  weight_kg,
  note: null,
})
const logs: LogsData = {
  mesocycleId: 'm1',
  dayIds: ['d1'],
  sessions: [session('w1', 1), session('w2', 2), session('w3', 3)],
  setLogs: [
    log('w1', 1, 10, 50),
    log('w1', 2, null, null),
    log('w2', 1, 8, 52.5),
    log('w2', 1, 12, 90, 'other'),
    log('w3', 1, 20, 99),
  ],
}

describe('exerciseView', () => {
  it('takes this week’s targets and rows, and earlier weeks as history', () => {
    const view = exerciseView(dayExercise, 2, logs, session('w2', 2))
    expect(view.sets).toHaveLength(2)
    expect(view.logged.map((row) => row.reps)).toEqual([8])
    expect(view.history.map((row) => row.program_week)).toEqual([1])
    expect(view.progress).toEqual({ done: 1, total: 2 })
    expect(exerciseImprovement(view, 2)).toMatchObject({
      kind: 'kg',
      amount: 2.5,
    })
  })

  it('is empty without logs or a session', () => {
    const view = exerciseView(dayExercise, 3, null, null)
    expect(view.progress).toEqual({ done: 0, total: 1 })
    expect(exerciseImprovement(view, 3)).toBeNull()
  })

  it('has no sets before the first version', () => {
    const later = {
      ...dayExercise,
      exercise_prescriptions: dayExercise.exercise_prescriptions.slice(1),
    }
    expect(exerciseView(later, 1, logs, null).progress).toEqual({
      done: 0,
      total: 0,
    })
  })
})
