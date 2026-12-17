// What the athlete types in a set row (spec decisions 2 and "Day / session
// screen"): reps in whole or half steps, weight in kg with up to 2 decimals,
// and a short note. A Spanish keyboard types a decimal comma, so both a
// comma and a point are read as the decimal separator; a value with a
// thousands separator ("1.234") is refused, not guessed.

export type ParseResult<T> = { ok: true; value: T | null } | { ok: false }

const REPS_PATTERN = /^\d{1,3}(?:[.,]\d)?$/
const WEIGHT_PATTERN = /^\d{1,4}(?:[.,]\d{1,2})?$/

/** The note limit of `set_logs.note` (characters, after trimming). */
export const NOTE_MAX_LENGTH = 200

function toNumber(text: string): number {
  return Number(text.replace(',', '.'))
}

/** Reps: 0 to 999.5 in steps of 0.5. Empty → null. */
export function parseRepsInput(text: string): ParseResult<number> {
  const trimmed = text.trim()
  if (trimmed === '') return { ok: true, value: null }
  if (!REPS_PATTERN.test(trimmed)) return { ok: false }
  const value = toNumber(trimmed)
  return Number.isInteger(value * 2) ? { ok: true, value } : { ok: false }
}

/** Weight in kg: 0 to 9999.99, up to 2 decimals. Empty → null. */
export function parseWeightInput(text: string): ParseResult<number> {
  const trimmed = text.trim()
  if (trimmed === '') return { ok: true, value: null }
  if (!WEIGHT_PATTERN.test(trimmed)) return { ok: false }
  return { ok: true, value: toNumber(trimmed) }
}

/** A set's note: trimmed, 1–200 characters. Blank → null. */
export function parseNoteInput(text: string): ParseResult<string> {
  const trimmed = text.trim()
  if (trimmed === '') return { ok: true, value: null }
  // Counted in code points, like Postgres char_length.
  if ([...trimmed].length > NOTE_MAX_LENGTH) return { ok: false }
  return { ok: true, value: trimmed }
}

/** A number for an input or a label: "11,5" in Spanish, "11.5" in English. */
export function formatDecimal(value: number | null, locale: string): string {
  if (value === null) return ''
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(value)
}

/** The session's free-text note: trimmed. Blank → null. */
export function parseSessionNote(text: string): ParseResult<string> {
  const trimmed = text.trim()
  return { ok: true, value: trimmed === '' ? null : trimmed }
}
