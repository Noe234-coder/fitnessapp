// One exercise of a training day in one program week, as the trainer reviews
// it (spec "Entreno"): each set's target (the prescription version in effect,
// D5) next to the logged set and last week's numbers.

import { effectiveVersion } from '@/features/builder/prescription'
import { isLoggedSet } from '@/features/training/day-status'
import { lastWeekLog, type LastWeek } from '@/features/training/last-week'

export type ReviewSetLog = {
  id: string
  training_session_id: string
  day_exercise_id: string
  set_number: number
  reps: number | null
  weight_kg: number | null
  note: string | null
}

export type ExerciseRow<P, L> = {
  setNumber: number
  prescribed: P | null
  logged: L | null
  last: LastWeek | null
}

export function exerciseRows<
  P extends { set_number: number },
  L extends ReviewSetLog,
>(input: {
  dayExercise: {
    id: string
    exercise_prescriptions: readonly {
      from_week: number
      prescribed_sets: readonly P[]
    }[]
  }
  week: number
  /** This week's session of the day, or null. */
  sessionId: string | null
  /** The day's sessions, every week. */
  sessions: readonly { id: string; program_week: number }[]
  /** Set logs of the block (any day, any week). */
  setLogs: readonly L[]
}): ExerciseRow<P, L>[] {
  const { dayExercise, week, sessionId } = input
  const prescribed =
    effectiveVersion([...dayExercise.exercise_prescriptions], week)
      ?.prescribed_sets ?? []
  const ofExercise = input.setLogs.filter(
    (row) => row.day_exercise_id === dayExercise.id,
  )
  const logged =
    sessionId === null
      ? []
      : ofExercise.filter((row) => row.training_session_id === sessionId)
  const weekOf = new Map(
    input.sessions.map((session) => [session.id, session.program_week]),
  )
  const history = ofExercise.flatMap((row) => {
    const programWeek = weekOf.get(row.training_session_id)
    return programWeek !== undefined && programWeek < week && isLoggedSet(row)
      ? [{ ...row, program_week: programWeek }]
      : []
  })
  const count = Math.max(
    0,
    ...prescribed.map((set) => set.set_number),
    ...logged.map((row) => row.set_number),
  )
  return Array.from({ length: count }, (_, index) => {
    const setNumber = index + 1
    return {
      setNumber,
      prescribed:
        prescribed.find((set) => set.set_number === setNumber) ?? null,
      logged: logged.find((row) => row.set_number === setNumber) ?? null,
      last: lastWeekLog(history, week, setNumber),
    }
  })
}
