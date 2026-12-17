// Pure helpers for prescriptions (docs/schema-v1.md D5, §4 "How his sheet
// maps"): which version applies to a week, and reading and writing rep and
// effort cells the way his sheets do.

/**
 * The version in effect for program week `week`: the one with the largest
 * `from_week ≤ week` (D5). Null when every version starts later.
 */
export function effectiveVersion<T extends { from_week: number }>(
  versions: T[],
  week: number,
): T | null {
  let best: T | null = null
  for (const version of versions) {
    if (
      version.from_week <= week &&
      (best === null || version.from_week > best.from_week)
    ) {
      best = version
    }
  }
  return best
}

/** The largest rep target the editor accepts (the column is a smallint). */
const MAX_REPS = 999

// "5/8", "5-8", "5–8", "20", each optionally followed by "x lado" or
// "por lado" (per side). Case and spaces don't matter.
const REPS_PATTERN =
  /^(\d{1,4})(?:\s*[/\-–]\s*(\d{1,4}))?\s*((?:x|por)\s*lado)?$/i

/**
 * A rep cell as he writes it: "5/8" or "5-8" → 5–8, "20" → 20–20,
 * "8/10 x lado" or "8/10 por lado" → 8–10 per side. Null when it is not a
 * valid target: blank, text, zero, a minimum above the maximum ("10/8") or a
 * number above 999.
 */
export function parseReps(
  text: string,
): { min: number; max: number; perSide: boolean } | null {
  const match = REPS_PATTERN.exec(text.trim())
  if (!match) return null
  const min = Number(match[1])
  const max = match[2] === undefined ? min : Number(match[2])
  if (min < 1 || min > max || max > MAX_REPS) return null
  return { min, max, perSide: match[3] !== undefined }
}

function range(min: number, max: number): string {
  return min === max ? String(min) : `${min}–${max}`
}

/**
 * A set's reps for display: "5–8", "20", "8–10 x lado". `perSideLabel` is the
 * translated "x lado".
 */
export function formatReps(
  set: {
    target_reps_min: number
    target_reps_max: number
    is_per_side: boolean
  },
  perSideLabel: string,
): string {
  const reps = range(set.target_reps_min, set.target_reps_max)
  return set.is_per_side ? `${reps} ${perSideLabel}` : reps
}

/** The translations `formatEffort` needs. */
export type EffortLabelKey =
  | 'builder.effort.rir'
  | 'builder.effort.failure'
  | 'builder.technique.myo_reps'
  | 'builder.technique.rest_pause'
  | 'builder.technique.drop_set'
  | 'builder.technique.partials'

const TECHNIQUE_KEYS: Record<string, EffortLabelKey> = {
  myo_reps: 'builder.technique.myo_reps',
  rest_pause: 'builder.technique.rest_pause',
  drop_set: 'builder.technique.drop_set',
  partials: 'builder.technique.partials',
}

/**
 * A set's effort for display: "RIR 0–1", "Fallo", plus the technique
 * ("Fallo + parciales"). Empty for a set without an effort (warm-up).
 */
export function formatEffort(
  set: {
    target_effort: string | null
    target_rir_min: number | null
    target_rir_max: number | null
    technique: string | null
  },
  t: (key: EffortLabelKey) => string,
): string {
  let effort: string
  if (set.target_effort === 'rir') {
    const min = set.target_rir_min ?? 0
    const max = set.target_rir_max ?? min
    effort = `${t('builder.effort.rir')} ${range(min, max)}`
  } else if (set.target_effort === 'failure') {
    effort = t('builder.effort.failure')
  } else {
    return ''
  }
  const techniqueKey =
    set.technique === null ? undefined : TECHNIQUE_KEYS[set.technique]
  return techniqueKey ? `${effort} + ${t(techniqueKey)}` : effort
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Days since 1970-01-01 of a local calendar date (immune to DST shifts). */
function dayNumber(year: number, monthIndex: number, day: number): number {
  return Math.round(Date.UTC(year, monthIndex, day) / DAY_MS)
}

/**
 * The program week `today` falls in, for a block starting on `startsOn`
 * (`YYYY-MM-DD`, a Monday, D6): week N starts on `startsOn + 7·(N−1)`.
 * Uses the device's local date; 1 before the block starts.
 */
export function currentProgramWeek(startsOn: string, today: Date): number {
  const [year = 0, month = 1, day = 1] = startsOn.split('-').map(Number)
  const days =
    dayNumber(today.getFullYear(), today.getMonth(), today.getDate()) -
    dayNumber(year, month - 1, day)
  return Math.max(1, Math.floor(days / 7) + 1)
}
