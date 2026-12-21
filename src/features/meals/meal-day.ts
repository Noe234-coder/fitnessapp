import {
  dayTotals,
  firstOption,
  optionMacros,
  sumMacros,
  type Macros,
  type MealForTotals,
  type OptionForMacros,
} from '@/features/nutrition/macros'

import type { DayType } from './day-type'
import type { MealLogRow } from './meal-logs-cache'
import type { TargetRow } from './meals-api'

// What the meals screen shows for one date (spec "Comidas"): the active
// plan's meals for the day type (plus any meal ticked that day, so a tick
// is never hidden), the ticks of older plans, what was eaten and the day's
// target. Macros come from nutrition/macros.ts, as in the builder.

type MealLike = {
  id: string
  day_type: string
  meal_options: readonly OptionForMacros[]
}

export type PlanLike<M extends MealLike = MealLike> = {
  id: string
  meals: readonly M[]
}

/**
 * The active plan's meals for `dayType` ('all' or the same), in the plan's
 * order, plus the meals ticked that day whatever their day type.
 * `ticks` are the logs of the shown date.
 */
export function shownMeals<M extends MealLike>(
  plan: PlanLike<M>,
  dayType: DayType,
  ticks: readonly MealLogRow[],
): M[] {
  const ticked = new Set(ticks.map((tick) => tick.meal_id))
  return plan.meals.filter(
    (meal) =>
      meal.day_type === 'all' ||
      meal.day_type === dayType ||
      ticked.has(meal.id),
  )
}

export type OtherTick<P extends PlanLike> = {
  plan: P
  meal: P['meals'][number]
  tick: MealLogRow
}

/**
 * The ticks of the date whose meal is not in the active plan (the trainer
 * changed the plan since), with the cached plan and meal they belong to.
 * A tick whose meal is not cached can't be shown and is left out.
 */
export function otherPlanTicks<P extends PlanLike>(
  plans: readonly P[],
  activePlanId: string | null,
  ticks: readonly MealLogRow[],
): OtherTick<P>[] {
  const result: OtherTick<P>[] = []
  for (const tick of ticks) {
    for (const plan of plans) {
      if (plan.id === activePlanId) continue
      const meal = plan.meals.find((candidate) => candidate.id === tick.meal_id)
      if (meal) {
        result.push({ plan, meal, tick })
        break
      }
    }
  }
  return result
}

/**
 * The option a tick counts: the chosen one when it is one of the meal's
 * options, else option 1 (none chosen, or the option was deleted).
 */
export function optionEaten<O extends OptionForMacros>(
  meal: { meal_options: readonly O[] },
  optionId: string | null,
): O | null {
  return (
    meal.meal_options.find((option) => option.id === optionId) ??
    firstOption(meal.meal_options)
  )
}

/** The macros of the ticked meals (each its eaten option). */
export function eatenMacros(
  ticked: readonly {
    meal: { meal_options: readonly OptionForMacros[] }
    optionId: string | null
  }[],
): Macros {
  return sumMacros(
    ticked.map(({ meal, optionId }) => {
      const option = optionEaten(meal, optionId)
      return option ? optionMacros(option.meal_option_items) : sumMacros([])
    }),
  )
}

/**
 * The saved target of `dayType` in force on `date`: the latest row with
 * effective_on ≤ date, or null. Unlike `latestTargets` (the builder's), it
 * never falls back to a later row: a past date had no target yet.
 */
export function targetOn<
  T extends Pick<TargetRow, 'day_type' | 'effective_on'>,
>(rows: readonly T[], dayType: DayType, date: string): T | null {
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

export type DayTarget = {
  macros: Macros
  /** A saved macro_targets row, or the plan's own totals. */
  source: 'target' | 'plan'
  effectiveOn: string | null
}

/** The day's target: the saved one on `date`, else the plan's totals. */
export function dayTarget(
  rows: readonly TargetRow[],
  meals: readonly MealForTotals[],
  dayType: DayType,
  date: string,
): DayTarget {
  const row = targetOn(rows, dayType, date)
  if (row) {
    return {
      macros: { protein: row.protein_g, carbs: row.carbs_g, fat: row.fat_g },
      source: 'target',
      effectiveOn: row.effective_on,
    }
  }
  return {
    macros: dayTotals(meals)[dayType],
    source: 'plan',
    effectiveOn: null,
  }
}
