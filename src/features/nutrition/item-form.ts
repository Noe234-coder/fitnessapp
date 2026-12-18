import { z } from 'zod'

import { isThousandsGrouping, parseDecimal, roundTo } from './decimal'
import { MAX_GRAMS, type NutritionFormErrorKey } from './form-errors'

// The item editor (React Hook Form + Zod): a food, an amount and its unit.
// 'unit' is allowed only for a food that has `unit_grams` (D8; the database
// checks it too, with a trigger).

export type ItemFormValues = {
  foodId: string
  amount: string
  unit: 'g' | 'unit'
}

export type ItemInput = {
  foodId: string
  amount: number
  amountUnit: 'g' | 'unit'
}

/**
 * `unitGramsOf` gives the selected food's `unit_grams` (null: no unit);
 * `locale` decides how numbers are read.
 */
export function itemFormSchema(
  unitGramsOf: (foodId: string) => number | null,
  locale: string,
) {
  return z
    .object({
      foodId: z.string(),
      amount: z.string(),
      unit: z.enum(['g', 'unit']),
    })
    .superRefine((value, ctx) => {
      const issue = (
        path: keyof ItemFormValues,
        message: NutritionFormErrorKey,
      ) => ctx.addIssue({ code: 'custom', path: [path], message })

      if (value.foodId === '')
        issue('foodId', 'nutrition.form.errors.foodRequired')
      const amount = parseDecimal(value.amount)
      if (isThousandsGrouping(value.amount, locale)) {
        issue('amount', 'nutrition.form.errors.thousands')
      } else if (
        amount === null ||
        roundTo(amount, 2) <= 0 ||
        amount > MAX_GRAMS
      ) {
        issue('amount', 'nutrition.form.errors.amount')
      }
      if (
        value.foodId !== '' &&
        value.unit === 'unit' &&
        unitGramsOf(value.foodId) === null
      ) {
        issue('unit', 'nutrition.form.errors.noUnit')
      }
    })
    .transform((value): ItemInput => ({
      foodId: value.foodId,
      amount: roundTo(parseDecimal(value.amount) ?? 0, 2),
      amountUnit: value.unit,
    }))
}
