import type { WeekTiming } from './weeks'

export type DayStatus = 'done' | 'incomplete' | 'pending' | 'skipped'

/**
 * A training day's status in a week (docs/schema-v1.md D6, spec "Week
 * view"), derived from its session, never stored:
 * - done: the session has `completed_at`;
 * - incomplete: the session has logged sets (isLoggedSet) but no
 *   `completed_at`;
 * - otherwise pending in the current or a future week, skipped in a past
 *   one. A session with only a note counts as no session.
 */
export function dayStatus(
  session: { completed_at: string | null; setCount: number } | null,
  timing: WeekTiming,
): DayStatus {
  if (session?.completed_at) return 'done'
  if (session && session.setCount > 0) return 'incomplete'
  return timing === 'past' ? 'skipped' : 'pending'
}

/**
 * Whether a set row counts as logged: a row with reps, kg and note all
 * empty (cleared, or written by an older version) counts as no set.
 */
export function isLoggedSet(row: {
  reps: number | null
  weight_kg: number | null
  note: string | null
}): boolean {
  return row.reps !== null || row.weight_kg !== null || row.note !== null
}
