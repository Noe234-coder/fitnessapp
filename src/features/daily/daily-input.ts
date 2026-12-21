import type { ParseResult } from '@/features/training/set-input'

// What the athlete types in the Diario card (spec "Today's card"). A
// Spanish keyboard types a decimal comma, so the weight takes a comma or a
// point. Steps are whole numbers, so "12.000" is read as twelve thousand.
// Sleep is hours and minutes ("7:30", "7h30", "7h", "7"), stored in minutes.

const WEIGHT_PATTERN = /^\d{1,3}(?:[.,]\d{1,2})?$/
const STEPS_PATTERN = /^\d{1,7}$/
const GROUPED_STEPS_PATTERN = /^\d{1,3}(?:([.,\s])\d{3})(?:\1\d{3})?$/

/** The most steps accepted (the column is an integer; ~10 million is plenty). */
export const MAX_STEPS = 9_999_999

/** Fasted weight in kg: more than 0, at most 999.99 (numeric(5,2)). */
export function parseWeightKg(text: string): ParseResult<number> {
  const trimmed = text.trim()
  if (trimmed === '') return { ok: true, value: null }
  if (!WEIGHT_PATTERN.test(trimmed)) return { ok: false }
  const value = Number(trimmed.replace(',', '.'))
  return value > 0 ? { ok: true, value } : { ok: false }
}

/** Steps: a whole number from 0, thousands separators allowed. */
export function parseSteps(text: string): ParseResult<number> {
  const trimmed = text.trim()
  if (trimmed === '') return { ok: true, value: null }
  let digits: string
  if (STEPS_PATTERN.test(trimmed)) digits = trimmed
  else if (GROUPED_STEPS_PATTERN.test(trimmed)) {
    digits = trimmed.replace(/[.,\s]/g, '')
  } else return { ok: false }
  const value = Number(digits)
  return value <= MAX_STEPS ? { ok: true, value } : { ok: false }
}

const SLEEP_PATTERNS = [
  /^(\d{1,2})$/,
  /^(\d{1,2}):(\d{2})$/,
  /^(\d{1,2})\s*h(?:\s*(\d{1,2})\s*(?:m|min)?)?$/i,
]

/** Sleep as h:mm, in minutes: 0 to 1440 (24 h), minutes below 60. */
export function parseSleepInput(text: string): ParseResult<number> {
  const trimmed = text.trim()
  if (trimmed === '') return { ok: true, value: null }
  for (const pattern of SLEEP_PATTERNS) {
    const match = pattern.exec(trimmed)
    if (!match) continue
    const hours = Number(match[1])
    const minutes = Number(match[2] ?? 0)
    const total = hours * 60 + minutes
    return minutes < 60 && total <= 1440
      ? { ok: true, value: total }
      : { ok: false }
  }
  return { ok: false }
}

/** Minutes as "7:05" (an average is rounded to whole minutes). */
export function formatSleep(minutes: number | null): string {
  if (minutes === null) return ''
  const total = Math.round(minutes)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
