// Macro arithmetic of a meal plan (docs/schema-v1.md D8, D9). Everything is
// computed from items × foods (per 100 g) and never stored: kcal is
// 4·P + 4·C + 9·F, a meal's target is its first option, and a day's totals
// are the sum of its meals. Values stay unrounded here; screens round only
// for display (format.ts). Each result goes through cleanFloat, so binary
// float noise (0.3 × 1.5 = 0.44999999999999996) never reaches the screen.

import { cleanFloat } from './decimal'

export type Macros = { protein: number; carbs: number; fat: number }

export const ZERO_MACROS: Macros = { protein: 0, carbs: 0, fat: 0 }

/** A food's macros per 100 g (ml is treated as g) and its optional unit. */
export type FoodMacros = {
  protein_g: number
  carbs_g: number
  fat_g: number
  unit_grams: number | null
}

export type ItemForMacros = {
  amount: number
  /** 'g' or 'unit' (the food's `unit_grams`). */
  amount_unit: string
  food: FoodMacros
}

/** A row of a plan in display order: position, then created_at, then id. */
export type Ordered = { position: number; created_at: string; id: string }

export type OptionForMacros = Ordered & {
  meal_option_items: readonly ItemForMacros[]
}

export type MealForTotals = {
  day_type: string
  meal_options: readonly OptionForMacros[]
}

export function kcal(macros: Macros): number {
  return cleanFloat(4 * macros.protein + 4 * macros.carbs + 9 * macros.fat)
}

/** The grams an item weighs: its amount, or amount × the food's unit. */
export function itemGrams(item: {
  amount: number
  amount_unit: string
  food: { unit_grams: number | null }
}): number {
  return item.amount_unit === 'unit'
    ? item.amount * (item.food.unit_grams ?? 0)
    : item.amount
}

export function itemMacros(item: ItemForMacros): Macros {
  const scale = itemGrams(item) / 100
  return {
    protein: cleanFloat(item.food.protein_g * scale),
    carbs: cleanFloat(item.food.carbs_g * scale),
    fat: cleanFloat(item.food.fat_g * scale),
  }
}

export function sumMacros(list: readonly Macros[]): Macros {
  return list.reduce(
    (total, macros) => ({
      protein: cleanFloat(total.protein + macros.protein),
      carbs: cleanFloat(total.carbs + macros.carbs),
      fat: cleanFloat(total.fat + macros.fat),
    }),
    ZERO_MACROS,
  )
}

export function optionMacros(items: readonly ItemForMacros[]): Macros {
  return sumMacros(items.map(itemMacros))
}

/** `a − b`, per macro. */
export function diffMacros(a: Macros, b: Macros): Macros {
  return {
    protein: cleanFloat(a.protein - b.protein),
    carbs: cleanFloat(a.carbs - b.carbs),
    fat: cleanFloat(a.fat - b.fat),
  }
}

export function compareDisplayOrder(a: Ordered, b: Ordered): number {
  return (
    a.position - b.position ||
    Date.parse(a.created_at) - Date.parse(b.created_at) ||
    a.id.localeCompare(b.id)
  )
}

/** A new array in display order (position, created_at, id). */
export function sortByDisplayOrder<T extends Ordered>(rows: readonly T[]): T[] {
  return [...rows].sort(compareDisplayOrder)
}

/** Option 1 of a meal: the first in display order, or null without options. */
export function firstOption<T extends Ordered>(
  options: readonly T[],
): T | null {
  return sortByDisplayOrder(options)[0] ?? null
}

/** A meal's target: its option 1's macros (D9); zero without options. */
export function mealTarget(meal: {
  meal_options: readonly OptionForMacros[]
}): Macros {
  const first = firstOption(meal.meal_options)
  return first ? optionMacros(first.meal_option_items) : ZERO_MACROS
}

/**
 * The plan's daily totals: training days count the meals for 'all' and
 * 'training', rest days those for 'all' and 'rest'.
 */
export function dayTotals(meals: readonly MealForTotals[]): {
  training: Macros
  rest: Macros
} {
  const total = (dayType: 'training' | 'rest') =>
    sumMacros(
      meals
        .filter((meal) => meal.day_type === 'all' || meal.day_type === dayType)
        .map(mealTarget),
    )
  return { training: total('training'), rest: total('rest') }
}

/** The saved target with the latest effective date, per day type. */
export function latestTargets<
  T extends { day_type: string; effective_on: string },
>(rows: readonly T[]): { training: T | null; rest: T | null } {
  const latest = (dayType: string) =>
    rows
      .filter((row) => row.day_type === dayType)
      .reduce<T | null>(
        (best, row) =>
          best === null || row.effective_on > best.effective_on ? row : best,
        null,
      )
  return { training: latest('training'), rest: latest('rest') }
}
