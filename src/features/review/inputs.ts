// What the trainer types when he corrects a daily metric, a measurement or
// the athlete's height. A comma or a point is the decimal separator; an
// empty field clears the value (null). Ranges follow the table checks
// (docs/schema-v1.md §4).

import type { ParseResult } from '@/features/training/set-input'

const NULL: ParseResult<never> = { ok: true, value: null }
const INVALID = { ok: false } as const

function decimal(
  text: string,
  integerDigits: number,
  decimals: number,
): number | null {
  const pattern = new RegExp(
    `^\\d{1,${integerDigits}}(?:[.,]\\d{1,${decimals}})?$`,
  )
  return pattern.test(text) ? Number(text.replace(',', '.')) : null
}

/** Fasted weight in kg: above 0, up to 2 decimals (numeric(5,2)). */
export function parseBodyWeight(text: string): ParseResult<number> {
  const trimmed = text.trim()
  if (trimmed === '') return NULL
  const value = decimal(trimmed, 3, 2)
  return value !== null && value > 0 ? { ok: true, value } : INVALID
}

/** Steps: a whole number, 0 or more. */
export function parseSteps(text: string): ParseResult<number> {
  const trimmed = text.trim()
  if (trimmed === '') return NULL
  return /^\d{1,7}$/.test(trimmed)
    ? { ok: true, value: Number(trimmed) }
    : INVALID
}

/** Sleep: "7:30", "7h30", "7h" or minutes ("450"); 0 to 1440 minutes. */
export function parseSleep(text: string): ParseResult<number> {
  const trimmed = text.trim().toLowerCase()
  if (trimmed === '') return NULL
  let minutes: number
  const hours = /^(\d{1,2})\s*(?::|h)\s*(\d{1,2})?$/.exec(trimmed)
  if (hours) {
    const extra = Number(hours[2] ?? 0)
    if (extra > 59) return INVALID
    minutes = Number(hours[1]) * 60 + extra
  } else if (/^\d{1,4}$/.test(trimmed)) {
    minutes = Number(trimmed)
  } else {
    return INVALID
  }
  return minutes <= 1440 ? { ok: true, value: minutes } : INVALID
}

/** Minutes as "7:30". Empty for null. */
export function formatSleep(minutes: number | null): string {
  if (minutes === null) return ''
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
}

/** Stress: a whole number from 0 to 10. */
export function parseStress(text: string): ParseResult<number> {
  const trimmed = text.trim()
  if (trimmed === '') return NULL
  if (!/^\d{1,2}$/.test(trimmed)) return INVALID
  const value = Number(trimmed)
  return value <= 10 ? { ok: true, value } : INVALID
}

/** A body circumference in cm: above 0, 1 decimal (numeric(5,1)). */
export function parseCentimetres(text: string): ParseResult<number> {
  const trimmed = text.trim()
  if (trimmed === '') return NULL
  const value = decimal(trimmed, 4, 1)
  return value !== null && value > 0 ? { ok: true, value } : INVALID
}

/** Height in cm: above 0, 1 decimal (numeric(4,1)). */
export function parseHeight(text: string): ParseResult<number> {
  const trimmed = text.trim()
  if (trimmed === '') return NULL
  const value = decimal(trimmed, 3, 1)
  return value !== null && value > 0 ? { ok: true, value } : INVALID
}
