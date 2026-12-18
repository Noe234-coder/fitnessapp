import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import { moveUpdates } from '@/features/library/category-order'
import { useTrainerId } from '@/features/library/library-api'
import type { Tables } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'

import type { DayType } from './day-types'
import { roundTo } from './decimal'
import type { FoodInput } from './food-form'
import type { ItemInput } from './item-form'
import { sortByDisplayOrder, type Macros } from './macros'
import { planSwapSave } from './swap-save'
import { NutritionError, nutritionErrorKey } from './nutrition-errors'
import type { SwapInput } from './swap-form'

// The meal builder's reads and writes (docs/schema-v1.md D8–D10): the
// trainer's foods and swaps, and his athletes' meal plans. Trainer screens
// are online only (CLAUDE.md): plain requests through TanStack Query, no
// outbox. RLS decides what may be read or written; reads are also filtered
// on trainer_id, because a trainer who is another trainer's athlete (D1)
// can read that trainer's rows too.
//
// Single-row edits are table writes; copying a plan, activating one and
// duplicating an option are SQL functions (one transaction each).

export const nutritionKeys = {
  all: ['nutrition'] as const,
  foods: (trainerId: string) => ['nutrition', 'foods', trainerId] as const,
  swaps: (trainerId: string) => ['nutrition', 'swaps', trainerId] as const,
  athletePlans: (trainerId: string, athleteId: string) =>
    ['nutrition', 'athlete-plans', trainerId, athleteId] as const,
  allPlans: (trainerId: string) =>
    ['nutrition', 'all-plans', trainerId] as const,
  plan: (planId: string) => ['nutrition', 'plan', planId] as const,
  targets: (trainerId: string, athleteId: string) =>
    ['nutrition', 'targets', trainerId, athleteId] as const,
}

function ensureOnline(): void {
  if (!navigator.onLine) throw new NutritionError('errors.network')
}

function fail(error: unknown): never {
  throw new NutritionError(nutritionErrorKey(error))
}

/** Throws a NutritionError unless the write touched exactly one row. */
function checkOneRow(result: {
  data: { id: string }[] | null
  error: unknown
}): void {
  if (result.error) fail(result.error)
  // RLS hides rows silently: zero rows means it is gone or not his.
  if (result.data?.length !== 1) {
    throw new NutritionError('nutrition.errors.notFound')
  }
}

// --- Foods -------------------------------------------------------------------

export type Food = Pick<
  Tables<'foods'>,
  | 'id'
  | 'name'
  | 'brand'
  | 'protein_g'
  | 'carbs_g'
  | 'fat_g'
  | 'unit_name'
  | 'unit_grams'
  | 'archived_at'
>

const FOOD_COLUMNS =
  'id, name, brand, protein_g, carbs_g, fat_g, unit_name, unit_grams, archived_at'

/**
 * Every food of the trainer, archived ones included (a plan still shows an
 * archived food). Filter with `visibleFoods`.
 */
export async function fetchFoods(trainerId: string): Promise<Food[]> {
  ensureOnline()
  const { data, error } = await supabase
    .from('foods')
    .select(FOOD_COLUMNS)
    .eq('trainer_id', trainerId)
    .order('name')
  if (error) fail(error)
  return data
}

export const foodsQuery = (trainerId: string) =>
  queryOptions({
    queryKey: nutritionKeys.foods(trainerId),
    queryFn: () => fetchFoods(trainerId),
    enabled: trainerId !== '',
  })

export function useFoods() {
  return useQuery(foodsQuery(useTrainerId()))
}

/** A new manual food (`source` 'manual'). */
export async function createFood(input: {
  trainerId: string
  food: FoodInput
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('foods')
      .insert({ trainer_id: input.trainerId, source: 'manual', ...input.food })
      .select('id'),
  )
}

/**
 * Removing the unit of a food that an item uses in units is refused by the
 * database (foodUnitInUse).
 */
export async function updateFood(input: {
  id: string
  food: FoodInput
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('foods')
      .update(input.food)
      .eq('id', input.id)
      .select('id'),
  )
}

/** Archives or restores a food; foods are never deleted from the app. */
export async function setFoodArchived(input: {
  id: string
  archived: boolean
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('foods')
      .update({ archived_at: input.archived ? new Date().toISOString() : null })
      .eq('id', input.id)
      .select('id'),
  )
}

// --- Swaps -------------------------------------------------------------------

const SWAP_COLUMNS = `
  id, nutrient_group, from_food_id, to_food_id, factor, factor_max, note, archived_at,
  from_food:foods!food_swaps_from_food_id_trainer_id_fkey(name, archived_at),
  to_food:foods!food_swaps_to_food_id_trainer_id_fkey(name, archived_at)
`

async function selectSwaps(trainerId: string) {
  return supabase
    .from('food_swaps')
    .select(SWAP_COLUMNS)
    .eq('trainer_id', trainerId)
}

export type Swap = NonNullable<
  Awaited<ReturnType<typeof selectSwaps>>['data']
>[number]

/** Every swap of the trainer, archived ones included, with the food names. */
export async function fetchSwaps(trainerId: string): Promise<Swap[]> {
  ensureOnline()
  const { data, error } = await selectSwaps(trainerId)
  if (error) fail(error)
  return data
}

export const swapsQuery = (trainerId: string) =>
  queryOptions({
    queryKey: nutritionKeys.swaps(trainerId),
    queryFn: () => fetchSwaps(trainerId),
    enabled: trainerId !== '',
  })

export function useSwaps() {
  return useQuery(swapsQuery(useTrainerId()))
}

/**
 * Saves a swap. With an id, edits that row. Without one, adds the pair:
 * refused (swapExists) if the pair is already in his active table; if it
 * was archived, that row is restored with the new values (the unique key
 * covers archived rows), otherwise a new row is inserted.
 */
export async function saveSwap(input: {
  trainerId: string
  id: string | null
  swap: SwapInput
}): Promise<void> {
  ensureOnline()
  const existing = await supabase
    .from('food_swaps')
    .select('id, archived_at')
    .eq('trainer_id', input.trainerId)
    .eq('from_food_id', input.swap.from_food_id)
    .eq('to_food_id', input.swap.to_food_id)
    .maybeSingle()
  if (existing.error) fail(existing.error)
  const plan = planSwapSave(input.id, existing.data)

  if (plan.kind === 'exists') {
    throw new NutritionError('nutrition.errors.swapExists')
  }
  if (plan.kind === 'update') {
    checkOneRow(
      await supabase
        .from('food_swaps')
        .update(input.swap)
        .eq('id', plan.id)
        .select('id'),
    )
    return
  }
  // insert, or restore the archived row of the pair with the new values.
  checkOneRow(
    await supabase
      .from('food_swaps')
      .upsert(
        { trainer_id: input.trainerId, ...input.swap, archived_at: null },
        { onConflict: 'from_food_id,to_food_id' },
      )
      .select('id'),
  )
  // An edited swap that moved to a restored pair is archived, not left
  // behind as a second swap.
  if (plan.kind === 'restore' && plan.archiveId !== null) {
    await setSwapArchived({ id: plan.archiveId, archived: true })
  }
}

export async function setSwapArchived(input: {
  id: string
  archived: boolean
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('food_swaps')
      .update({ archived_at: input.archived ? new Date().toISOString() : null })
      .eq('id', input.id)
      .select('id'),
  )
}

// --- Meal plan lists -----------------------------------------------------------

export type MealPlanSummary = Pick<
  Tables<'meal_plans'>,
  'id' | 'name' | 'status' | 'athlete_id' | 'created_at'
>

const PLAN_SUMMARY_COLUMNS = 'id, name, status, athlete_id, created_at'

const STATUS_ORDER: Record<string, number> = {
  active: 0,
  draft: 1,
  archived: 2,
}

/** Active first, then drafts, then archived; the newest first within each. */
function sortPlans(rows: MealPlanSummary[]): MealPlanSummary[] {
  return rows.sort(
    (a, b) =>
      (STATUS_ORDER[a.status] ?? 3) - (STATUS_ORDER[b.status] ?? 3) ||
      b.created_at.localeCompare(a.created_at),
  )
}

/** One athlete's meal plans by this trainer. */
export async function fetchAthleteMealPlans(
  trainerId: string,
  athleteId: string,
): Promise<MealPlanSummary[]> {
  ensureOnline()
  const { data, error } = await supabase
    .from('meal_plans')
    .select(PLAN_SUMMARY_COLUMNS)
    .eq('trainer_id', trainerId)
    .eq('athlete_id', athleteId)
  if (error) fail(error)
  return sortPlans(data)
}

/** Every meal plan of his active athletes (the sources a copy can use). */
export async function fetchAllMealPlans(
  trainerId: string,
): Promise<MealPlanSummary[]> {
  ensureOnline()
  const { data, error } = await supabase
    .from('meal_plans')
    .select(PLAN_SUMMARY_COLUMNS)
    .eq('trainer_id', trainerId)
  if (error) fail(error)
  return sortPlans(data)
}

export function useAthleteMealPlans(athleteId: string) {
  const trainerId = useTrainerId()
  return useQuery({
    queryKey: nutritionKeys.athletePlans(trainerId, athleteId),
    queryFn: () => fetchAthleteMealPlans(trainerId, athleteId),
    enabled: trainerId !== '' && athleteId !== '',
  })
}

export function useAllMealPlans() {
  const trainerId = useTrainerId()
  return useQuery({
    queryKey: nutritionKeys.allPlans(trainerId),
    queryFn: () => fetchAllMealPlans(trainerId),
    enabled: trainerId !== '',
  })
}

// --- One meal plan's tree ------------------------------------------------------

// Each child has one composite FK to its parent (D3); the embeds name it.
// Foods come with archived ones too: a plan keeps showing what it uses.
const MEAL_PLAN_TREE = `
  id, trainer_id, athlete_id, name, status, guidelines,
  athlete:profiles!meal_plans_athlete_id_fkey(full_name),
  meals!meals_meal_plan_id_athlete_id_trainer_id_fkey(
    id, name, position, day_type, notes, created_at,
    meal_options!meal_options_meal_id_athlete_id_trainer_id_fkey(
      id, position, label, notes, created_at,
      meal_option_items!meal_option_items_meal_option_id_athlete_id_trainer_id_fkey(
        id, food_id, position, amount, amount_unit, created_at,
        food:foods!meal_option_items_food_id_trainer_id_fkey(
          id, name, brand, protein_g, carbs_g, fat_g, unit_name, unit_grams, archived_at
        )
      )
    )
  )
`

async function selectMealPlanTree(trainerId: string, planId: string) {
  return supabase
    .from('meal_plans')
    .select(MEAL_PLAN_TREE)
    .eq('id', planId)
    .eq('trainer_id', trainerId)
    .maybeSingle()
}

export type MealPlanTree = NonNullable<
  Awaited<ReturnType<typeof selectMealPlanTree>>['data']
>
export type Meal = MealPlanTree['meals'][number]
export type MealOption = Meal['meal_options'][number]
export type MealOptionItem = MealOption['meal_option_items'][number]

/** Display order at every level: position, then created_at, then id. */
function sortTree(tree: MealPlanTree): MealPlanTree {
  return {
    ...tree,
    meals: sortByDisplayOrder(tree.meals).map((meal) => ({
      ...meal,
      meal_options: sortByDisplayOrder(meal.meal_options).map((option) => ({
        ...option,
        meal_option_items: sortByDisplayOrder(option.meal_option_items),
      })),
    })),
  }
}

/** One of the trainer's meal plans with its tree, or null if not his. */
export async function fetchMealPlan(
  trainerId: string,
  planId: string,
): Promise<MealPlanTree | null> {
  ensureOnline()
  const { data, error } = await selectMealPlanTree(trainerId, planId)
  if (error) fail(error)
  return data === null ? null : sortTree(data)
}

export function useMealPlan(planId: string) {
  const trainerId = useTrainerId()
  return useQuery({
    // Per trainer too: on a shared browser, a trainer signed in after another
    // must never be shown the other's cached plan.
    queryKey: [...nutritionKeys.plan(planId), trainerId],
    queryFn: () => fetchMealPlan(trainerId, planId),
    enabled: trainerId !== '' && planId !== '',
  })
}

// --- Daily targets -------------------------------------------------------------

export type MacroTarget = Pick<
  Tables<'macro_targets'>,
  | 'id'
  | 'effective_on'
  | 'day_type'
  | 'protein_g'
  | 'carbs_g'
  | 'fat_g'
  | 'note'
>

/** The athlete's saved daily targets by this trainer, newest first. */
export async function fetchMacroTargets(
  trainerId: string,
  athleteId: string,
): Promise<MacroTarget[]> {
  ensureOnline()
  const { data, error } = await supabase
    .from('macro_targets')
    .select('id, effective_on, day_type, protein_g, carbs_g, fat_g, note')
    .eq('trainer_id', trainerId)
    .eq('athlete_id', athleteId)
    .order('effective_on', { ascending: false })
    .order('day_type', { ascending: false })
  if (error) fail(error)
  return data
}

export function useMacroTargets(athleteId: string) {
  const trainerId = useTrainerId()
  return useQuery({
    queryKey: nutritionKeys.targets(trainerId, athleteId),
    queryFn: () => fetchMacroTargets(trainerId, athleteId),
    enabled: trainerId !== '' && athleteId !== '',
  })
}

function targetColumns(macros: Macros) {
  return {
    protein_g: roundTo(macros.protein, 2),
    carbs_g: roundTo(macros.carbs, 2),
    fat_g: roundTo(macros.fat, 2),
  }
}

/**
 * Saves the plan's current totals as the athlete's daily targets from
 * `effectiveOn` (D9): one upsert of the training and rest rows on their
 * natural key, so saving twice on one date overwrites that date.
 */
export async function saveDailyTargets(input: {
  trainerId: string
  athleteId: string
  effectiveOn: string
  note: string | null
  training: Macros
  rest: Macros
}): Promise<void> {
  ensureOnline()
  const base = {
    trainer_id: input.trainerId,
    athlete_id: input.athleteId,
    effective_on: input.effectiveOn,
    note: input.note,
  }
  const { data, error } = await supabase
    .from('macro_targets')
    .upsert(
      [
        { ...base, day_type: 'training', ...targetColumns(input.training) },
        { ...base, day_type: 'rest', ...targetColumns(input.rest) },
      ],
      { onConflict: 'athlete_id,effective_on,day_type' },
    )
    .select('id')
  if (error) fail(error)
  if (data.length !== 2) throw new NutritionError('errors.unknown')
}

// --- Meal plan writes ----------------------------------------------------------

/** A new empty draft plan for one of his athletes. Returns its id. */
export async function createMealPlan(input: {
  trainerId: string
  athleteId: string
  name: string
}): Promise<string> {
  ensureOnline()
  const { data, error } = await supabase
    .from('meal_plans')
    .insert({
      trainer_id: input.trainerId,
      athlete_id: input.athleteId,
      name: input.name,
    })
    .select('id')
    .single()
  if (error) fail(error)
  return data.id
}

/**
 * Deep-copies one of his plans into a new draft for one of his athletes
 * (`copy_meal_plan`). Returns the new plan's id.
 */
export async function copyMealPlan(input: {
  sourceId: string
  targetAthleteId: string
  name: string
}): Promise<string> {
  ensureOnline()
  const { data, error } = await supabase.rpc('copy_meal_plan', {
    p_source_id: input.sourceId,
    p_target_athlete_id: input.targetAthleteId,
    p_new_name: input.name,
  })
  if (error) fail(error)
  return data
}

/**
 * Makes the plan the athlete's active one; his current active plan from
 * this trainer is archived in the same transaction.
 */
export async function activateMealPlan(id: string): Promise<void> {
  ensureOnline()
  const { error } = await supabase.rpc('activate_meal_plan', {
    p_meal_plan_id: id,
  })
  if (error) fail(error)
}

export async function archiveMealPlan(id: string): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('meal_plans')
      .update({ status: 'archived' })
      .eq('id', id)
      .select('id'),
  )
}

export async function updateMealPlan(input: {
  id: string
  name?: string
  guidelines?: string | null
}): Promise<void> {
  ensureOnline()
  const { id, ...columns } = input
  checkOneRow(
    await supabase.from('meal_plans').update(columns).eq('id', id).select('id'),
  )
}

type PlanTable = 'meal_plans' | 'meals' | 'meal_options' | 'meal_option_items'

/**
 * Deletes a plan row and everything under it (cascade). A plan or meal
 * that athlete logs point at is refused by the database (hasLogs).
 */
async function deleteRow(table: PlanTable, id: string): Promise<void> {
  ensureOnline()
  checkOneRow(await supabase.from(table).delete().eq('id', id).select('id'))
}

export const deleteMealPlan = (id: string) => deleteRow('meal_plans', id)
export const deleteMeal = (id: string) => deleteRow('meals', id)
export const deleteOption = (id: string) => deleteRow('meal_options', id)
export const deleteItem = (id: string) => deleteRow('meal_option_items', id)

type Positioned = { id: string; position: number }

/**
 * Moves `rows[index]` (in display order) one place up (-1) or down (1) by
 * writing new positions (`moveUpdates`). One request per row: if one
 * fails, the next move repairs the order.
 */
async function writePositions(
  table: Exclude<PlanTable, 'meal_plans'>,
  move: { rows: readonly Positioned[]; index: number; direction: -1 | 1 },
): Promise<void> {
  ensureOnline()
  const updates = moveUpdates(move.rows, move.index, move.direction)
  const results = await Promise.all(
    updates.map(({ id, position }) =>
      supabase.from(table).update({ position }).eq('id', id).select('id'),
    ),
  )
  results.forEach(checkOneRow)
}

type Move = { rows: readonly Positioned[]; index: number; direction: -1 | 1 }

export const moveMeal = (move: Move) => writePositions('meals', move)
export const moveOption = (move: Move) => writePositions('meal_options', move)
export const moveItem = (move: Move) =>
  writePositions('meal_option_items', move)

/** The ownership columns copied down to every child row (D3). */
export type Owner = { trainer_id: string; athlete_id: string }

export async function addMeal(input: {
  plan: Owner & { id: string }
  name: string
  dayType: DayType
  position: number
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('meals')
      .insert({
        trainer_id: input.plan.trainer_id,
        athlete_id: input.plan.athlete_id,
        meal_plan_id: input.plan.id,
        name: input.name,
        day_type: input.dayType,
        position: input.position,
      })
      .select('id'),
  )
}

export async function updateMeal(input: {
  id: string
  name: string
  dayType: DayType
  notes: string | null
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('meals')
      .update({ name: input.name, day_type: input.dayType, notes: input.notes })
      .eq('id', input.id)
      .select('id'),
  )
}

export async function addOption(input: {
  meal: Owner & { id: string }
  position: number
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('meal_options')
      .insert({
        trainer_id: input.meal.trainer_id,
        athlete_id: input.meal.athlete_id,
        meal_id: input.meal.id,
        position: input.position,
      })
      .select('id'),
  )
}

export async function updateOption(input: {
  id: string
  label: string | null
  notes: string | null
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('meal_options')
      .update({ label: input.label, notes: input.notes })
      .eq('id', input.id)
      .select('id'),
  )
}

/** Copies an option and its items right after it (`duplicate_meal_option`). */
export async function duplicateOption(id: string): Promise<void> {
  ensureOnline()
  const { error } = await supabase.rpc('duplicate_meal_option', {
    p_meal_option_id: id,
  })
  if (error) fail(error)
}

function itemColumns(item: ItemInput) {
  return {
    food_id: item.foodId,
    amount: item.amount,
    amount_unit: item.amountUnit,
  }
}

export async function addItem(input: {
  option: Owner & { id: string }
  item: ItemInput
  position: number
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('meal_option_items')
      .insert({
        trainer_id: input.option.trainer_id,
        athlete_id: input.option.athlete_id,
        meal_option_id: input.option.id,
        position: input.position,
        ...itemColumns(input.item),
      })
      .select('id'),
  )
}

export async function updateItem(input: {
  id: string
  item: ItemInput
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('meal_option_items')
      .update(itemColumns(input.item))
      .eq('id', input.id)
      .select('id'),
  )
}

/**
 * A mutation over one of the writes above that refreshes every nutrition
 * query (`['nutrition']`) once it has finished, failed or not (a failed
 * move may have written some rows). Its `error` is a NutritionError: show
 * `t(nutritionErrorKey(error))`.
 */
export function useNutritionMutation<TInput, TResult = void>(
  write: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: write,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: nutritionKeys.all }),
  })
}
