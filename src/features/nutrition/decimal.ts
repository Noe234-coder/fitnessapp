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

const SPANISH_THOUSANDS = /^\d{1,3}(?:\.\d{3})+$/

/**
 * True when `text` reads as a number with thousands points in Spanish
 * ("1.000", "12.500"): parseDecimal would take it as a decimal (1, 12.5), so
 * the forms refuse it in `es` instead of saving a value 1000 times smaller.
 */
export function isThousandsGrouping(text: string, locale: string): boolean {
  return locale.split('-')[0] === 'es' && SPANISH_THOUSANDS.test(text.trim())
}

/** Moves the decimal point of `value` by `places`, on its written decimals. */
function shift(value: number, places: number): number {
  const [mantissa, exponent = '0'] = String(value).split('e')
  return Number(`${mantissa}e${Number(exponent) + places}`)
}

/**
 * `value` rounded to `digits` decimals (what a numeric(p, digits) stores),
 * halves away from zero. It rounds the decimal JavaScript prints, so 1.005
 * gives 1.01 (plain `Math.round(1.005 * 100)` gives 1). Never returns -0.
 */
export function roundTo(value: number, digits: number): number {
  const rounded = shift(Math.round(shift(Math.abs(value), digits)), -digits)
  return value < 0 && rounded !== 0 ? -rounded : rounded
}

/**
 * `value` without binary float noise (0.3 × 1.5 is 0.44999999999999996):
 * rounded to 6 decimals, far below anything shown or stored.
 */
export function cleanFloat(value: number): number {
  return roundTo(value, 6)
}
