import { queryOptions } from '@tanstack/react-query'

import { sortByDisplayOrder } from '@/features/nutrition/macros'
import { readAll } from '@/features/training/training-api'
import { addDays, localDateString } from '@/features/training/weeks'
import { supabase } from '@/lib/supabase'

import type { MealLogRow, MealLogsData } from './meal-logs-cache'

// The meals screen's reads (spec "Offline"): his non-draft meal plans with
// their trees, the trainer's swaps with the foods they point at, his daily
// targets and his meal logs of the last 90 days (plus one older date when
// he opens it). The keys start with 'athlete' and his user id, so they are
// persisted for offline use (lib/query-client.ts). Writes go through the
// outbox, never through here.

export const mealKeys = {
  plans: (userId: string) => ['athlete', userId, 'meal-plans'] as const,
  swaps: (userId: string) => ['athlete', userId, 'swaps'] as const,
  targets: (userId: string) => ['athlete', userId, 'macro-targets'] as const,
  logsAll: (userId: string) => ['athlete', userId, 'meal-logs'] as const,
  logsOn: (userId: string, date: string) =>
    ['athlete', userId, 'meal-logs', date] as const,
}

/** How many days of meal logs the phone keeps. */
export const MEAL_LOG_DAYS = 90

// Each child has one composite FK to its parent (D3); the embeds name it,
// as the meal builder does (nutrition-api.ts).
const PLAN_TREE = `
  id, trainer_id, name, status, guidelines,
  meals!meals_meal_plan_id_athlete_id_trainer_id_fkey(
    id, name, position, day_type, notes, created_at,
    meal_options!meal_options_meal_id_athlete_id_trainer_id_fkey(
      id, position, label, notes, created_at,
      meal_option_items!meal_option_items_meal_option_id_athlete_id_trainer_id_fkey(
        id, food_id, position, amount, amount_unit, created_at,
        food:foods!meal_option_items_food_id_trainer_id_fkey(
          id, name, protein_g, carbs_g, fat_g, unit_name, unit_grams
        )
      )
    )
  )
`

function selectPlans(userId: string) {
  return supabase
    .from('meal_plans')
    .select(PLAN_TREE)
    .eq('athlete_id', userId)
    .neq('status', 'draft')
}

type RawPlan = NonNullable<
  Awaited<ReturnType<typeof selectPlans>>['data']
>[number]

export type AthleteMealPlan = RawPlan
export type AthleteMeal = RawPlan['meals'][number]
export type AthleteOption = AthleteMeal['meal_options'][number]
export type AthleteItem = AthleteOption['meal_option_items'][number]

/** Display order at every level: position, then created_at, then id. */
function sortPlan(plan: RawPlan): AthleteMealPlan {
  return {
    ...plan,
    meals: sortByDisplayOrder(plan.meals).map((meal) => ({
      ...meal,
      meal_options: sortByDisplayOrder(meal.meal_options).map((option) => ({
        ...option,
        meal_option_items: sortByDisplayOrder(option.meal_option_items),
      })),
    })),
  }
}

/** His active and archived meal plans (a few small trees). */
export async function fetchMealPlans(
  userId: string,
): Promise<AthleteMealPlan[]> {
  const { data, error } = await selectPlans(userId)
  if (error) throw new Error(`meal plans: ${error.code}`)
  return data.map(sortPlan)
}

export const mealPlansQuery = (userId: string) =>
  queryOptions({
    queryKey: mealKeys.plans(userId),
    queryFn: () => fetchMealPlans(userId),
    enabled: userId !== '',
  })

const SWAP_COLUMNS = `
  id, trainer_id, from_food_id, factor, factor_max, nutrient_group, note,
  to_food:foods!food_swaps_to_food_id_trainer_id_fkey(id, name, unit_name, unit_grams)
`

function selectSwaps() {
  return supabase
    .from('food_swaps')
    .select(SWAP_COLUMNS)
    .is('archived_at', null)
}

export type AthleteSwap = NonNullable<
  Awaited<ReturnType<typeof selectSwaps>>['data']
>[number]

/**
 * The swaps he can read (RLS: his active trainer's; a trainer who is his
 * own athlete also reads his own), not archived. The screen keeps those of
 * the plan's trainer.
 */
export async function fetchSwaps(): Promise<AthleteSwap[]> {
  const { data, error } = await selectSwaps()
  if (error) throw new Error(`swaps: ${error.code}`)
  return data
}

export const swapsQuery = (userId: string) =>
  queryOptions({
    queryKey: mealKeys.swaps(userId),
    queryFn: fetchSwaps,
    enabled: userId !== '',
  })

export type TargetRow = {
  effective_on: string
  day_type: string
  protein_g: number
  carbs_g: number
  fat_g: number
}

/** His daily macro targets, every saved row (a few a month at most). */
export async function fetchTargets(userId: string): Promise<TargetRow[]> {
  const { data, error } = await supabase
    .from('macro_targets')
    .select('effective_on, day_type, protein_g, carbs_g, fat_g')
    .eq('athlete_id', userId)
  if (error) throw new Error(`targets: ${error.code}`)
  return data
}

export const targetsQuery = (userId: string) =>
  queryOptions({
    queryKey: mealKeys.targets(userId),
    queryFn: () => fetchTargets(userId),
    enabled: userId !== '',
  })

const MEAL_LOG_SELECT = 'athlete_id, meal_id, logged_on, meal_option_id'

/** His meal logs from `since` on (the last 90 days). */
export async function fetchMealLogs(userId: string): Promise<MealLogsData> {
  const since = addDays(localDateString(new Date()), -MEAL_LOG_DAYS)
  const rows = await readAll<MealLogRow>((from, to) =>
    supabase
      .from('meal_logs')
      .select(MEAL_LOG_SELECT)
      .eq('athlete_id', userId)
      .gte('logged_on', since)
      .order('id')
      .range(from, to),
  )
  return { since, rows }
}

export const mealLogsQuery = (userId: string) =>
  queryOptions({
    queryKey: mealKeys.logsAll(userId),
    queryFn: () => fetchMealLogs(userId),
    enabled: userId !== '',
  })

/** His meal logs of one date older than the kept window. */
export async function fetchMealLogsOn(
  userId: string,
  date: string,
): Promise<MealLogsData> {
  const { data, error } = await supabase
    .from('meal_logs')
    .select(MEAL_LOG_SELECT)
    .eq('athlete_id', userId)
    .eq('logged_on', date)
  if (error) throw new Error(`meal logs: ${error.code}`)
  return { since: null, rows: data }
}

export const mealLogsOnQuery = (
  userId: string,
  date: string,
  enabled: boolean,
) =>
  queryOptions({
    queryKey: mealKeys.logsOn(userId, date),
    queryFn: () => fetchMealLogsOn(userId, date),
    enabled: userId !== '' && enabled,
  })
