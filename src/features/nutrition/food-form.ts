import { z } from 'zod'

import { isThousandsGrouping, parseDecimal, roundTo } from './decimal'
import {
  MAX_GRAMS,
  TEXT_MAX_LENGTH,
  type NutritionFormErrorKey,
} from './form-errors'

// The food form (React Hook Form + Zod): values as typed, validation, and
// the columns of `foods` it writes (D8: macros per 100 g, ml as g; an
// optional unit, both fields or neither).

export type FoodFormValues = {
  name: string
  brand: string
  protein: string
  carbs: string
  fat: string
  unitName: string
  unitGrams: string
}

/** The editable columns of a food, validated and trimmed. */
export type FoodInput = {
  name: string
  brand: string | null
  protein_g: number
  carbs_g: number
  fat_g: number
  unit_name: string | null
  unit_grams: number | null
}

/** A macro per 100 g: 0 to 100, stored with two decimals. */
function parseMacro(text: string): number | null {
  const value = parseDecimal(text)
  return value !== null && value <= 100 ? roundTo(value, 2) : null
}

/** The food form's schema; `locale` decides how numbers are read. */
export function foodFormSchema(locale: string) {
  return z
    .object({
      name: z.string(),
      brand: z.string(),
      protein: z.string(),
      carbs: z.string(),
      fat: z.string(),
      unitName: z.string(),
      unitGrams: z.string(),
    })
    .superRefine((value, ctx) => {
      const issue = (
        path: keyof FoodFormValues,
        message: NutritionFormErrorKey,
      ) => ctx.addIssue({ code: 'custom', path: [path], message })

      const name = value.name.trim()
      if (name === '') issue('name', 'nutrition.form.errors.nameRequired')
      else if (name.length > TEXT_MAX_LENGTH) {
        issue('name', 'nutrition.form.errors.nameTooLong')
      }
      if (value.brand.trim().length > TEXT_MAX_LENGTH) {
        issue('brand', 'nutrition.form.errors.brandTooLong')
      }
      for (const macro of ['protein', 'carbs', 'fat'] as const) {
        if (isThousandsGrouping(value[macro], locale)) {
          issue(macro, 'nutrition.form.errors.thousands')
        } else if (parseMacro(value[macro]) === null) {
          issue(macro, 'nutrition.form.errors.macro')
        }
      }

      const unitName = value.unitName.trim()
      const unitGrams = value.unitGrams.trim()
      if (unitName === '' && unitGrams === '') return
      if (unitName === '')
        issue('unitName', 'nutrition.form.errors.unitIncomplete')
      else if (unitName.length > TEXT_MAX_LENGTH) {
        issue('unitName', 'nutrition.form.errors.nameTooLong')
      }
      if (unitGrams === '') {
        issue('unitGrams', 'nutrition.form.errors.unitIncomplete')
      } else if (isThousandsGrouping(unitGrams, locale)) {
        issue('unitGrams', 'nutrition.form.errors.thousands')
      } else {
        const grams = parseDecimal(unitGrams)
        if (grams === null || roundTo(grams, 2) <= 0 || grams > MAX_GRAMS) {
          issue('unitGrams', 'nutrition.form.errors.unitGrams')
        }
      }
    })
    .transform((value): FoodInput => {
      // Valid here: the refinement above ran first.
      const brand = value.brand.trim()
      const unitName = value.unitName.trim()
      const unitGrams = parseDecimal(value.unitGrams)
      const hasUnit = unitName !== '' && unitGrams !== null
      return {
        name: value.name.trim(),
        brand: brand === '' ? null : brand,
        protein_g: parseMacro(value.protein) ?? 0,
        carbs_g: parseMacro(value.carbs) ?? 0,
        fat_g: parseMacro(value.fat) ?? 0,
        unit_name: hasUnit ? unitName : null,
        unit_grams: hasUnit ? roundTo(unitGrams, 2) : null,
      }
    })
}

/** A stored number as the form shows it: the locale's decimal separator. */
export function numberText(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 3,
    useGrouping: false,
  }).format(value)
}

/** The form's starting values: blank for a new food, or the food's own. */
export function foodFormDefaults(
  food: FoodInput | null,
  locale: string,
): FoodFormValues {
  if (food === null) {
    return {
      name: '',
      brand: '',
      protein: '',
      carbs: '',
      fat: '',
      unitName: '',
      unitGrams: '',
    }
  }
  return {
    name: food.name,
    brand: food.brand ?? '',
    protein: numberText(food.protein_g, locale),
    carbs: numberText(food.carbs_g, locale),
    fat: numberText(food.fat_g, locale),
    unitName: food.unit_name ?? '',
    unitGrams:
      food.unit_grams === null ? '' : numberText(food.unit_grams, locale),
  }
}
