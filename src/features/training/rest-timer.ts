// The rest timer's state (spec 2026-12-23 "Workout screen"). It stores the
// time the rest ends, not a countdown, so it stays right while the app is in
// the background or after a reload. Kept on this device only.

export const DEFAULT_REST_S = 120
export const REST_STEP_S = 15
const MIN_REST_S = 15
const MAX_REST_S = 600
/** Longer than any rest, extensions included: the phone's clock moved. */
export const MAX_RUNNING_S = 1800

const KEY = 'fitnessapp.restTimer'

export type RestTimer = {
  /** The rest chosen last, in seconds. */
  durationS: number
  /** When the running rest ends (epoch ms), or null. */
  endsAt: number | null
}

export type TimerStorage = Pick<Storage, 'getItem' | 'setItem'>

function clampDuration(seconds: number): number {
  return Math.min(MAX_REST_S, Math.max(MIN_REST_S, seconds))
}

export function stepDuration(seconds: number, delta: number): number {
  return clampDuration(seconds + delta)
}

/** 65 → "1:05". */
export function formatClock(seconds: number): string {
  const rest = String(seconds % 60).padStart(2, '0')
  return `${Math.floor(seconds / 60)}:${rest}`
}

export function secondsLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000))
}

export function readTimer(storage: TimerStorage, now: number): RestTimer {
  const idle: RestTimer = { durationS: DEFAULT_REST_S, endsAt: null }
  let stored: unknown
  try {
    stored = JSON.parse(storage.getItem(KEY) ?? 'null')
  } catch {
    return idle
  }
  if (typeof stored !== 'object' || stored === null) return idle
  const { durationS, endsAt } = stored as Record<string, unknown>
  const left = typeof endsAt === 'number' ? secondsLeft(endsAt, now) : 0
  return {
    durationS:
      typeof durationS === 'number' && Number.isInteger(durationS)
        ? clampDuration(durationS)
        : DEFAULT_REST_S,
    endsAt:
      typeof endsAt === 'number' && left > 0 && left <= MAX_RUNNING_S
        ? endsAt
        : null,
  }
}

export function writeTimer(storage: TimerStorage, timer: RestTimer): void {
  try {
    storage.setItem(KEY, JSON.stringify(timer))
  } catch {
    // Storage blocked or full: the timer still runs, it is only forgotten.
  }
}
