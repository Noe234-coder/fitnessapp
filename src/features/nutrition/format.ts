// Number display for the nutrition screens. The locale decides the decimal
// separator ("25,8" in es, "25.8" in en). Rounding happens only here.

function formatter(locale: string, digits: number): Intl.NumberFormat {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: digits,
    useGrouping: false,
  })
}

/** Grams of a macro or an amount: at most one decimal. */
export function formatGrams(value: number, locale: string): string {
  return formatter(locale, 1).format(value)
}

export function formatKcal(value: number, locale: string): string {
  return formatter(locale, 0).format(value)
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
  const factor = 10 ** digits
  const rounded = Math.round(value * factor) / factor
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
