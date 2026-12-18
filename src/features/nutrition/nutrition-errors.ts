import { errorCode, isNetworkError } from '@/features/auth/auth-errors'

export type NutritionErrorKey =
  | 'nutrition.errors.hasLogs'
  | 'nutrition.errors.swapExists'
  | 'nutrition.errors.otherActive'
  | 'nutrition.errors.foodHasNoUnit'
  | 'nutrition.errors.foodUnitInUse'
  | 'nutrition.errors.notFound'
  | 'nutrition.errors.invalidRequest'
  | 'nutrition.errors.forbidden'
  | 'errors.network'
  | 'errors.unknown'

/** A failed nutrition request, carrying the i18n key of its message. */
export class NutritionError extends Error {
  readonly key: NutritionErrorKey

  constructor(key: NutritionErrorKey) {
    super(key)
    this.name = 'NutritionError'
    this.key = key
  }
}

function messageOf(error: unknown): string {
  return typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
    ? error.message
    : ''
}

/**
 * The i18n key for a failed food, swap or meal plan request.
 *
 * - 23503 (foreign key): a delete of a meal plan or meal that athlete logs
 *   still point at (`on delete no action`). Foods are archived, never
 *   deleted, so no other write of these screens can cause it.
 * - 23505: a swap pair that already exists, or an activation refused by the
 *   one-active-plan index (another trainer's active plan, which this
 *   trainer can't see or archive).
 * - 23514 with `food_has_no_unit` / `food_unit_in_use`: the unit triggers (D8).
 * - P0001 `not_found` / `invalid_request`: the meal builder functions.
 * - 42501: RLS, e.g. an athlete who is no longer his.
 */
export function nutritionErrorKey(error: unknown): NutritionErrorKey {
  if (error instanceof NutritionError) return error.key
  if (isNetworkError(error)) return 'errors.network'
  const code = errorCode(error)
  const message = messageOf(error)
  if (code === '23503') return 'nutrition.errors.hasLogs'
  if (code === '23505') {
    if (message.includes('food_swaps')) return 'nutrition.errors.swapExists'
    if (message.includes('one_active')) return 'nutrition.errors.otherActive'
  }
  if (code === '23514') {
    if (message === 'food_has_no_unit') return 'nutrition.errors.foodHasNoUnit'
    if (message === 'food_unit_in_use') return 'nutrition.errors.foodUnitInUse'
  }
  if (code === 'P0001') {
    if (message === 'not_found') return 'nutrition.errors.notFound'
    if (message === 'invalid_request') return 'nutrition.errors.invalidRequest'
  }
  if (code === '42501') return 'nutrition.errors.forbidden'
  return 'errors.unknown'
}
