import { NAME_MAX_LENGTH } from '@/features/library/library-validation'

/** The messages of the nutrition forms' fields: i18n keys. */
export type NutritionFormErrorKey =
  | 'nutrition.form.errors.nameRequired'
  | 'nutrition.form.errors.nameTooLong'
  | 'nutrition.form.errors.brandTooLong'
  | 'nutrition.form.errors.macro'
  | 'nutrition.form.errors.unitIncomplete'
  | 'nutrition.form.errors.unitGrams'
  | 'nutrition.form.errors.foodRequired'
  | 'nutrition.form.errors.amount'
  | 'nutrition.form.errors.noUnit'
  | 'nutrition.form.errors.groupRequired'
  | 'nutrition.form.errors.sameFood'
  | 'nutrition.form.errors.factor'
  | 'nutrition.form.errors.factorMaxBelow'
  | 'nutrition.form.errors.thousands'

/** The longest name or brand the forms accept. */
export const TEXT_MAX_LENGTH = NAME_MAX_LENGTH

/** The largest value of a numeric(7, 2) column (amounts, unit grams). */
export const MAX_GRAMS = 99999.99

/** The text of a field whose message is a NutritionFormErrorKey. */
export function formErrorKey(
  message: string | undefined,
): NutritionFormErrorKey | null {
  return message?.startsWith('nutrition.form.errors.')
    ? (message as NutritionFormErrorKey)
    : null
}
