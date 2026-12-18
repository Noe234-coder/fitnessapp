import { describe, expect, it } from 'vitest'

import { NutritionError, nutritionErrorKey } from './nutrition-errors'

describe('nutritionErrorKey', () => {
  it('keeps the key of a NutritionError', () => {
    expect(
      nutritionErrorKey(new NutritionError('nutrition.errors.notFound')),
    ).toBe('nutrition.errors.notFound')
  })

  it('maps a network failure', () => {
    expect(nutritionErrorKey(new TypeError('Failed to fetch'))).toBe(
      'errors.network',
    )
  })

  it('maps a delete blocked by logs (23503) to hasLogs', () => {
    expect(
      nutritionErrorKey({
        code: '23503',
        message:
          'update or delete on table "meals" violates foreign key constraint "meal_logs_meal_id_athlete_id_fkey" on table "meal_logs"',
      }),
    ).toBe('nutrition.errors.hasLogs')
  })

  it('maps the swap pair and one-active-plan unique violations', () => {
    expect(
      nutritionErrorKey({
        code: '23505',
        message:
          'duplicate key value violates unique constraint "food_swaps_from_food_id_to_food_id_key"',
      }),
    ).toBe('nutrition.errors.swapExists')
    expect(
      nutritionErrorKey({
        code: '23505',
        message:
          'duplicate key value violates unique constraint "meal_plans_one_active_per_athlete_idx"',
      }),
    ).toBe('nutrition.errors.otherActive')
    expect(nutritionErrorKey({ code: '23505', message: 'x_pkey' })).toBe(
      'errors.unknown',
    )
  })

  it('maps the unit trigger codes', () => {
    expect(
      nutritionErrorKey({ code: '23514', message: 'food_has_no_unit' }),
    ).toBe('nutrition.errors.foodHasNoUnit')
    expect(
      nutritionErrorKey({ code: '23514', message: 'food_unit_in_use' }),
    ).toBe('nutrition.errors.foodUnitInUse')
  })

  it('maps the function codes and RLS refusals', () => {
    expect(nutritionErrorKey({ code: 'P0001', message: 'not_found' })).toBe(
      'nutrition.errors.notFound',
    )
    expect(
      nutritionErrorKey({ code: 'P0001', message: 'invalid_request' }),
    ).toBe('nutrition.errors.invalidRequest')
    expect(
      nutritionErrorKey({
        code: '42501',
        message:
          'new row violates row-level security policy for table "meal_plans"',
      }),
    ).toBe('nutrition.errors.forbidden')
  })

  it('maps anything else to errors.unknown', () => {
    expect(nutritionErrorKey({ code: 'XX000', message: 'boom' })).toBe(
      'errors.unknown',
    )
    expect(nutritionErrorKey(null)).toBe('errors.unknown')
  })
})
