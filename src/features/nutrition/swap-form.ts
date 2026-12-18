import { z } from 'zod'

import { isThousandsGrouping, parseDecimal, roundTo } from './decimal'
import type { NutritionFormErrorKey } from './form-errors'

// The swap form (D10): a directed swap from one food to another, with a
// factor or a factor range applied to the grams, in a nutrient group.

export const NUTRIENT_GROUPS = ['carbs', 'protein', 'fat'] as const
export type NutrientGroup = (typeof NUTRIENT_GROUPS)[number]

/** The i18n key of each group's name. */
export const GROUP_LABELS = {
  carbs: 'nutrition.swaps.groups.carbs',
  protein: 'nutrition.swaps.groups.protein',
  fat: 'nutrition.swaps.groups.fat',
} as const satisfies Record<NutrientGroup, string>

export type SwapFormValues = {
  group: NutrientGroup | ''
  fromFoodId: string
  toFoodId: string
  factor: string
  factorMax: string
  note: string
}

/** The editable columns of a swap, validated. */
export type SwapInput = {
  nutrient_group: NutrientGroup
  from_food_id: string
  to_food_id: string
  factor: number
  factor_max: number | null
  note: string | null
}

/** The largest value of a numeric(6, 3) column. */
const MAX_FACTOR = 999.999

/** A factor: above 0, stored with three decimals. */
function parseFactor(text: string): number | null {
  const value = parseDecimal(text)
  if (value === null) return null
  const rounded = roundTo(value, 3)
  return rounded > 0 && rounded <= MAX_FACTOR ? rounded : null
}

function isGroup(value: string): value is NutrientGroup {
  return (NUTRIENT_GROUPS as readonly string[]).includes(value)
}

/** The swap form's schema; `locale` decides how numbers are read. */
export function swapFormSchema(locale: string) {
  return z
    .object({
      group: z.enum([...NUTRIENT_GROUPS, '']),
      fromFoodId: z.string(),
      toFoodId: z.string(),
      factor: z.string(),
      factorMax: z.string(),
      note: z.string(),
    })
    .superRefine((value, ctx) => {
      const issue = (
        path: keyof SwapFormValues,
        message: NutritionFormErrorKey,
      ) => ctx.addIssue({ code: 'custom', path: [path], message })

      if (value.group === '')
        issue('group', 'nutrition.form.errors.groupRequired')
      if (value.fromFoodId === '') {
        issue('fromFoodId', 'nutrition.form.errors.foodRequired')
      }
      if (value.toFoodId === '') {
        issue('toFoodId', 'nutrition.form.errors.foodRequired')
      } else if (value.toFoodId === value.fromFoodId) {
        issue('toFoodId', 'nutrition.form.errors.sameFood')
      }
      if (isThousandsGrouping(value.factor, locale)) {
        issue('factor', 'nutrition.form.errors.thousands')
        return
      }
      const factor = parseFactor(value.factor)
      if (factor === null) {
        issue('factor', 'nutrition.form.errors.factor')
        return
      }
      if (value.factorMax.trim() === '') return
      if (isThousandsGrouping(value.factorMax, locale)) {
        issue('factorMax', 'nutrition.form.errors.thousands')
        return
      }
      const factorMax = parseFactor(value.factorMax)
      if (factorMax === null) issue('factorMax', 'nutrition.form.errors.factor')
      else if (factorMax < factor) {
        issue('factorMax', 'nutrition.form.errors.factorMaxBelow')
      }
    })
    .transform((value): SwapInput => {
      // Valid here: the refinement above ran first.
      const note = value.note.trim()
      return {
        nutrient_group: isGroup(value.group) ? value.group : 'carbs',
        from_food_id: value.fromFoodId,
        to_food_id: value.toFoodId,
        factor: parseFactor(value.factor) ?? 1,
        factor_max:
          value.factorMax.trim() === '' ? null : parseFactor(value.factorMax),
        note: note === '' ? null : note,
      }
    })
}

type GroupableSwap = {
  nutrient_group: string
  from_food: { name: string }
  to_food: { name: string }
}

/**
 * Swaps per nutrient group, each sorted by the from food's name, then the
 * to food's (Spanish order). Rows of an unknown group are left out.
 */
export function groupSwaps<T extends GroupableSwap>(
  rows: readonly T[],
): Record<NutrientGroup, T[]> {
  const sorted = [...rows].sort(
    (a, b) =>
      a.from_food.name.localeCompare(b.from_food.name, 'es') ||
      a.to_food.name.localeCompare(b.to_food.name, 'es'),
  )
  return {
    carbs: sorted.filter((row) => row.nutrient_group === 'carbs'),
    protein: sorted.filter((row) => row.nutrient_group === 'protein'),
    fat: sorted.filter((row) => row.nutrient_group === 'fat'),
  }
}
