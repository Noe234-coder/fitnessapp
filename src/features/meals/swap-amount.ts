import { cleanFloat } from '@/features/nutrition/decimal'

// What a swap means for one item (D10, spec "Swaps"): the target food's
// grams are the item's grams × factor (× factor_max for a range), and for a
// food with a unit, how many units that is. Display only: nothing is logged.

export type SwapAmount = {
  gramsMin: number
  /** The top of a range, or null for a single factor. */
  gramsMax: number | null
  /** Units of the target food, or null when it has no unit. */
  unitsMin: number | null
  unitsMax: number | null
}

export function swapAmount(
  grams: number,
  swap: {
    factor: number
    factor_max: number | null
    unit_grams: number | null
  },
): SwapAmount {
  const gramsMin = cleanFloat(grams * swap.factor)
  const gramsMax =
    swap.factor_max === null || swap.factor_max === swap.factor
      ? null
      : cleanFloat(grams * swap.factor_max)
  const units = (value: number | null) =>
    value === null || !swap.unit_grams
      ? null
      : cleanFloat(value / swap.unit_grams)
  return {
    gramsMin,
    gramsMax,
    unitsMin: units(gramsMin),
    unitsMax: units(gramsMax),
  }
}
