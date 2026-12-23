// How far along a workout is (spec 2026-12-23 "Workout screen"). A set is
// done when it has reps; the total is the prescribed sets plus the extra
// sets logged, so an empty extra row never makes an exercise incomplete.

export type Progress = { done: number; total: number }

/** `logged`: the exercise's set rows of this session. */
export function exerciseProgress(
  prescribed: number,
  logged: readonly { set_number: number; reps: number | null }[],
): Progress {
  const done = logged.filter((row) => row.reps !== null)
  const extra = done.filter((row) => row.set_number > prescribed)
  return { done: done.length, total: prescribed + extra.length }
}

export function isComplete({ done, total }: Progress): boolean {
  return total > 0 && done >= total
}

function hasSetsLeft({ done, total }: Progress): boolean {
  return done < total
}

/** The exercise to open first, or null when nothing is left. */
export function firstIncomplete(list: readonly Progress[]): number | null {
  const index = list.findIndex(hasSetsLeft)
  return index === -1 ? null : index
}

/** The next exercise with sets left after `from`, wrapping round. */
export function nextIncomplete(
  list: readonly Progress[],
  from: number,
): number | null {
  for (let step = 1; step < list.length; step++) {
    const index = (from + step) % list.length
    const progress = list[index]
    if (progress && hasSetsLeft(progress)) return index
  }
  return null
}
