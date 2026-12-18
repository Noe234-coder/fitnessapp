// "Last week" next to each set's inputs (spec "Day / session screen"): the
// most recent earlier program week of this mesocycle with a log for this day
// exercise and set number.

export type LoggedSet = {
  program_week: number
  set_number: number
  reps: number | null
  weight_kg: number | null
}

export type LastWeek = {
  week: number
  reps: number | null
  weight_kg: number | null
}

/** `logs`: the day exercise's logged sets, any week, with their week. */
export function lastWeekLog(
  logs: readonly LoggedSet[],
  week: number,
  setNumber: number,
): LastWeek | null {
  let best: LoggedSet | null = null
  for (const row of logs) {
    if (row.set_number !== setNumber || row.program_week >= week) continue
    if (row.reps === null && row.weight_kg === null) continue
    if (best === null || row.program_week > best.program_week) best = row
  }
  return best
    ? { week: best.program_week, reps: best.reps, weight_kg: best.weight_kg }
    : null
}

/**
 * "8 × 60", or "S3: 8 × 60" when it is not the previous week. `number`
 * formats a decimal for the UI language; `weekPrefix` gives "S3".
 */
export function formatLastWeek(
  log: LastWeek,
  currentWeek: number,
  format: {
    number: (value: number) => string
    weekPrefix: (week: number) => string
  },
): string {
  const reps = log.reps === null ? null : format.number(log.reps)
  const weight = log.weight_kg === null ? null : format.number(log.weight_kg)
  const body = weight === null ? (reps ?? '') : `${reps ?? '—'} × ${weight}`
  return log.week === currentWeek - 1
    ? body
    : `${format.weekPrefix(log.week)}: ${body}`
}
