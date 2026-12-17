const DECIMAL = /^\d+(?:[.,]\d+)?$/

/**
 * A non-negative number as typed on a Spanish or English keyboard: "12,5"
 * or "12.5", trimmed. Null for anything else (blank, signs, text, more than
 * one separator).
 */
export function parseDecimal(text: string): number | null {
  const trimmed = text.trim()
  if (!DECIMAL.test(trimmed)) return null
  return Number(trimmed.replace(',', '.'))
}

/** `value` rounded to `digits` decimals (what a numeric(p, digits) stores). */
export function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}
