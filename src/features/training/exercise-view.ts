import { effectiveVersion } from '@/features/builder/prescription'

import { isLoggedSet } from './day-status'
import {
  bestImprovement,
  setImprovement,
  type Improvement,
} from './improvements'
import { lastWeekLog, type LoggedSet } from './last-week'
import type { LogsData, SessionRow, SetLogRow } from './logs-cache'
import { exerciseProgress, type Progress } from './session-progress'
import type { DayExercise, PrescribedSet } from './training-api'

/** One exercise of the workout, with everything the screen derives from it. */
export type ExerciseView = {
  dayExercise: DayExercise
  /** This week's targets. */
  sets: PrescribedSet[]
  /** This session's rows. */
  logged: SetLogRow[]
  /** The logged sets of the block's earlier weeks. */
  history: LoggedSet[]
  progress: Progress
}

export function exerciseView(
  dayExercise: DayExercise,
  week: number,
  logs: LogsData | null,
  session: SessionRow | null,
): ExerciseView {
  const sets =
    effectiveVersion(dayExercise.exercise_prescriptions, week)
      ?.prescribed_sets ?? []
  const rows = (logs?.setLogs ?? []).filter(
    (row) => row.day_exercise_id === dayExercise.id,
  )
  const logged = session
    ? rows.filter((row) => row.training_session_id === session.id)
    : []
  const weekBySession = new Map(
    (logs?.sessions ?? [])
      .filter((row) => row.program_week < week)
      .map((row) => [row.id, row.program_week]),
  )
  const history = rows.flatMap((row) => {
    const programWeek = weekBySession.get(row.training_session_id)
    return programWeek !== undefined && isLoggedSet(row)
      ? [{ ...row, program_week: programWeek }]
      : []
  })
  return {
    dayExercise,
    sets,
    logged,
    history,
    progress: exerciseProgress(sets.length, logged),
  }
}

/** The exercise's line in the summary, or null when no set improved. */
export function exerciseImprovement(
  view: ExerciseView,
  week: number,
): Improvement | null {
  return bestImprovement(
    view.logged.map((row) => {
      const before = lastWeekLog(view.history, week, row.set_number)
      const target = view.sets.find((set) => set.set_number === row.set_number)
      return before
        ? setImprovement(row, before, target?.target_reps_min ?? null)
        : null
    }),
  )
}
