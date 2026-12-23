// What got better since the previous time (spec 2026-12-23 "Summary"): more
// kg while still reaching the target reps, or more reps at the same kg.

export type SetValue = { reps: number | null; weight_kg: number | null }

export type Improvement = {
  kind: 'kg' | 'reps'
  amount: number
  before: SetValue
  now: SetValue
}

/** Weights have 2 decimals: 22.3 − 22.1 is 0.2, not 0.1999…. */
function difference(a: number, b: number): number {
  return Math.round((a - b) * 100) / 100
}

/**
 * `minReps` is the set's minimum target; null for an extra set, which then
 * needs at least the previous reps for more kg to count.
 */
export function setImprovement(
  now: SetValue,
  before: SetValue,
  minReps: number | null,
): Improvement | null {
  if (now.reps === null || before.reps === null) return null
  const values = {
    before: { reps: before.reps, weight_kg: before.weight_kg },
    now: { reps: now.reps, weight_kg: now.weight_kg },
  }
  if (now.weight_kg === before.weight_kg) {
    return now.reps > before.reps
      ? {
          kind: 'reps',
          amount: difference(now.reps, before.reps),
          ...values,
        }
      : null
  }
  if (now.weight_kg === null || before.weight_kg === null) return null
  return now.weight_kg > before.weight_kg &&
    now.reps >= (minReps ?? before.reps)
    ? {
        kind: 'kg',
        amount: difference(now.weight_kg, before.weight_kg),
        ...values,
      }
    : null
}

/** An exercise's one line in the summary: kg before reps, then the most. */
export function bestImprovement(
  list: readonly (Improvement | null)[],
): Improvement | null {
  let best: Improvement | null = null
  for (const item of list) {
    if (!item) continue
    if (
      best === null ||
      (item.kind === best.kind
        ? item.amount > best.amount
        : item.kind === 'kg')
    ) {
      best = item
    }
  }
  return best
}
