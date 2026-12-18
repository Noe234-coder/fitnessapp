// Number display for the nutrition screens. The locale decides the decimal
// separator ("25,8" in es, "25.8" in en). Rounding happens only here.

import { cleanFloat, roundTo } from './decimal'

function formatter(locale: string, digits: number): Intl.NumberFormat {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: digits,
    useGrouping: false,
  })
}

/**
 * `value` as shown with `digits` decimals. Grams are stored with two
 * decimals (numeric(…, 2)), so a value is rounded to two first: a computed
 * total and its saved copy always show the same.
 */
function shown(value: number, digits: number): number {
  return roundTo(roundTo(cleanFloat(value), 2), digits)
}

/** Grams of a macro or an amount: at most one decimal. */
export function formatGrams(value: number, locale: string): string {
  return formatter(locale, 1).format(shown(value, 1))
}

export function formatKcal(value: number, locale: string): string {
  return formatter(locale, 0).format(roundTo(cleanFloat(value), 0))
}

/**
 * A difference with its sign: "+2,3", "−4" (a real minus sign), "0" when it
 * rounds to zero.
 */
export function formatSigned(
  value: number,
  locale: string,
  digits = 1,
): string {
  const rounded = shown(value, digits)
  if (rounded === 0) return formatter(locale, digits).format(0)
  const text = formatter(locale, digits).format(Math.abs(rounded))
  return `${rounded > 0 ? '+' : '−'}${text}`
}

/** A swap factor: "×1,5", or a range "×1,2–1,3". */
export function formatFactor(
  factor: number,
  factorMax: number | null,
  locale: string,
): string {
  const format = formatter(locale, 3)
  return factorMax === null || factorMax === factor
    ? `×${format.format(factor)}`
    : `×${format.format(factor)}–${format.format(factorMax)}`
}
