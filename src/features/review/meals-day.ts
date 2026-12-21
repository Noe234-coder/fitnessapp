// One day of the Comidas tab (spec "Comidas"; the step 9 rules): the active
// plan's meals for the day type with their ticks, ticks of other plans, and
// the eaten macros (the chosen option, or option 1) against the day's
// target (the latest saved target of that day type on or before the date,
// or the plan's own totals). Macros use the meal builder's functions.

import {
  dayTotals,
  firstOption,
  optionMacros,
  sortByDisplayOrder,
  sumMacros,
  ZERO_MACROS,
  type Macros,
  type OptionForMacros,
} from '@/features/nutrition/macros'

export type DayType = 'training' | 'rest'

export type OptionLike = OptionForMacros & { label: string | null }

export type MealLike = {
  id: string
  name: string
  position: number
  created_at: string
  day_type: string
  meal_options: readonly OptionLike[]
}

export type PlanLike = {
  id: string
  status: string
  meals: readonly MealLike[]
}

export type MealLogLike = {
  meal_id: string
  logged_on: string
  meal_option_id: string | null
}

export type TargetLike = {
  day_type: string
  effective_on: string
  protein_g: number
  carbs_g: number
  fat_g: number
}

/** Automatic day type: training when a session was performed that date. */
export function isTrainingDate(
  sessions: readonly { performed_on: string }[],
  date: string,
): boolean {
  return sessions.some((session) => session.performed_on === date)
}

/**
 * The saved target of `dayType` in force on `date`: the latest row with
 * `effective_on ≤ date`. Null when none had started (no future fallback:
 * that is right for the builder, wrong for a past day).
 */
export function targetOn<T extends TargetLike>(
  rows: readonly T[],
  date: string,
  dayType: DayType,
): T | null {
  return rows.reduce<T | null>(
    (best, row) =>
      row.day_type === dayType &&
      row.effective_on <= date &&
      (best === null || row.effective_on > best.effective_on)
        ? row
        : best,
    null,
  )
}

export type MealsDay<M extends MealLike, L extends MealLogLike> = {
  /** The active plan's meals shown that day, each with its tick. */
  meals: { meal: M; log: L | null; option: M['meal_options'][number] | null }[]
  /** Ticks of meals outside the active plan (meal null: not readable). */
  olderTicks: {
    meal: M | null
    log: L
    option: M['meal_options'][number] | null
  }[]
  eaten: Macros
  /** Null without a saved target and without an active plan. */
  target: Macros | null
  targetSource: 'saved' | 'plan'
}

function eatenOption<M extends MealLike>(
  meal: M,
  log: MealLogLike,
): M['meal_options'][number] | null {
  return (
    meal.meal_options.find((option) => option.id === log.meal_option_id) ?? null
  )
}

export function mealsDay<M extends MealLike, L extends MealLogLike>(input: {
  plans: readonly { id: string; status: string; meals: readonly M[] }[]
  /** The athlete's meal logs of that date. */
  logs: readonly L[]
  dayType: DayType
  targets: readonly TargetLike[]
  date: string
}): MealsDay<M, L> {
  const active = input.plans.find((plan) => plan.status === 'active') ?? null
  const logOf = new Map(input.logs.map((log) => [log.meal_id, log]))
  const meals = active
    ? sortByDisplayOrder(active.meals)
        .filter(
          (meal) =>
            meal.day_type === 'all' ||
            meal.day_type === input.dayType ||
            logOf.has(meal.id),
        )
        .map((meal) => {
          const log = logOf.get(meal.id) ?? null
          return { meal, log, option: log ? eatenOption(meal, log) : null }
        })
    : []
  const activeIds = new Set(active?.meals.map((meal) => meal.id) ?? [])
  const otherMeals = new Map<string, M>(
    input.plans
      .filter((plan) => plan !== active)
      .flatMap((plan) => plan.meals.map((meal) => [meal.id, meal] as const)),
  )
  const olderTicks = input.logs
    .filter((log) => !activeIds.has(log.meal_id))
    .map((log) => {
      const meal = otherMeals.get(log.meal_id) ?? null
      return { meal, log, option: meal ? eatenOption(meal, log) : null }
    })

  const eaten = sumMacros(
    [...meals, ...olderTicks].flatMap(({ meal, log, option }) => {
      if (!log || !meal) return []
      const chosen = option ?? firstOption(meal.meal_options)
      return [chosen ? optionMacros(chosen.meal_option_items) : ZERO_MACROS]
    }),
  )

  const saved = targetOn(input.targets, input.date, input.dayType)
  if (saved) {
    return {
      meals,
      olderTicks,
      eaten,
      target: {
        protein: saved.protein_g,
        carbs: saved.carbs_g,
        fat: saved.fat_g,
      },
      targetSource: 'saved',
    }
  }
  return {
    meals,
    olderTicks,
    eaten,
    target: active ? dayTotals(active.meals)[input.dayType] : null,
    targetSource: 'plan',
  }
}
