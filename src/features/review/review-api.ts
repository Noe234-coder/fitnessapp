import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import { useTrainerId } from '@/features/library/library-api'
import { sortByDisplayOrder } from '@/features/nutrition/macros'
import { readAll } from '@/features/training/training-api'
import { addDays } from '@/features/training/weeks'
import type { Tables, TablesUpdate } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'

import { badgeWindowStart } from './checkin-status'
import type { ActivityRow } from './last-activity'
import { ReviewError } from './review-errors'

// The trainer's review screens (spec step 11): reads of his athletes' logs,
// check-ins and measurements, and his corrections, marks and profile edits.
// Trainer screens are online only (CLAUDE.md): plain requests through
// TanStack Query, keys under ['review', trainerId, …], never persisted
// (those are the 'athlete' keys). RLS decides what may be read or written;
// plan reads are also filtered on trainer_id (his own blocks and plans).

export const reviewKeys = {
  all: (trainerId: string) => ['review', trainerId] as const,
  list: (trainerId: string, athleteIds: readonly string[], monday: string) =>
    ['review', trainerId, 'list', monday, ...athleteIds] as const,
  block: (trainerId: string, blockId: string) =>
    ['review', trainerId, 'block', blockId] as const,
  blockLogs: (trainerId: string, athleteId: string, blockId: string) =>
    ['review', trainerId, 'block-logs', athleteId, blockId] as const,
  dailyWeek: (trainerId: string, athleteId: string, monday: string) =>
    ['review', trainerId, 'daily', athleteId, monday] as const,
  mealPlans: (trainerId: string, athleteId: string) =>
    ['review', trainerId, 'meal-plans', athleteId] as const,
  mealWeek: (trainerId: string, athleteId: string, monday: string) =>
    ['review', trainerId, 'meal-week', athleteId, monday] as const,
  checkins: (trainerId: string, athleteId: string) =>
    ['review', trainerId, 'checkins', athleteId] as const,
  measurements: (trainerId: string, athleteId: string) =>
    ['review', trainerId, 'measurements', athleteId] as const,
}

function fail(error: { code?: string; message?: string }): never {
  throw error
}

function ensureOnline(): void {
  if (!navigator.onLine) throw new ReviewError('errors.network')
}

/** Throws unless the write touched exactly one row (RLS hides silently). */
function checkOneRow(result: {
  data: { id: string }[] | null
  error: { code?: string; message?: string } | null
}): void {
  if (result.error) fail(result.error)
  if (result.data?.length !== 1) throw new ReviewError('review.errors.notSaved')
}

// --- Athletes list -----------------------------------------------------------

export type ListCheckin = Pick<
  Tables<'weekly_checkins'>,
  'id' | 'athlete_id' | 'week_starts_on' | 'updated_at'
>
export type ReviewMark = Pick<
  Tables<'checkin_reviews'>,
  'weekly_checkin_id' | 'reviewed_at'
>
export type ListSummary = {
  checkins: ListCheckin[]
  reviews: ReviewMark[]
  activity: Map<string, ActivityRow>
}

/**
 * For the athletes list: his athletes' check-ins of the badge window, his
 * reviews of them, and each athlete's last activity (one view).
 */
export async function fetchListSummary(
  trainerId: string,
  athleteIds: readonly string[],
  todayMonday: string,
): Promise<ListSummary> {
  const ids = [...athleteIds]
  const [checkins, activity] = await Promise.all([
    // His reviews come embedded (filtered on his trainer_id: a self-linked
    // trainer also reads other trainers' reviews of his own check-ins).
    supabase
      .from('weekly_checkins')
      .select(
        'id, athlete_id, week_starts_on, updated_at, checkin_reviews(weekly_checkin_id, reviewed_at)',
      )
      .in('athlete_id', ids)
      .gte('week_starts_on', badgeWindowStart(todayMonday))
      .eq('checkin_reviews.trainer_id', trainerId),
    supabase
      .from('athlete_last_activity')
      .select(
        'athlete_id, last_session_on, last_daily_on, last_meal_on, last_measurement_on, last_checkin_at',
      )
      .in('athlete_id', ids),
  ])
  if (checkins.error) fail(checkins.error)
  if (activity.error) fail(activity.error)
  return {
    checkins: checkins.data,
    reviews: checkins.data.flatMap((row) => row.checkin_reviews),
    activity: new Map(
      activity.data.flatMap((row) =>
        row.athlete_id === null ? [] : [[row.athlete_id, row] as const],
      ),
    ),
  }
}

export function useListSummary(
  athleteIds: readonly string[],
  todayMonday: string,
) {
  const trainerId = useTrainerId()
  return useQuery({
    queryKey: reviewKeys.list(trainerId, athleteIds, todayMonday),
    queryFn: () => fetchListSummary(trainerId, athleteIds, todayMonday),
    enabled: trainerId !== '' && athleteIds.length > 0,
  })
}

// --- Entreno -------------------------------------------------------------------

// Same tree as the athlete's (training-api.ts), filtered on his trainer_id.
const BLOCK_TREE = `
  id, name, starts_on, status,
  training_days!training_days_mesocycle_id_template_fkey(
    id, name, position, kind,
    day_exercises!day_exercises_training_day_id_template_fkey(
      id, position, notes,
      exercise:exercises!day_exercises_exercise_id_trainer_id_fkey(
        name, technique_notes, video_url
      ),
      exercise_prescriptions!exercise_prescriptions_day_exercise_id_template_fkey(
        id, from_week,
        prescribed_sets!prescribed_sets_exercise_prescription_id_template_fkey(
          id, set_number, target_reps_min, target_reps_max, is_per_side,
          target_effort, target_rir_min, target_rir_max, technique, notes
        )
      )
    )
  )
`

function selectBlock(trainerId: string, blockId: string) {
  return supabase
    .from('mesocycles')
    .select(BLOCK_TREE)
    .eq('trainer_id', trainerId)
    .eq('id', blockId)
    .maybeSingle()
}

type RawBlock = NonNullable<Awaited<ReturnType<typeof selectBlock>>['data']>
export type ReviewDay = RawBlock['training_days'][number]
export type ReviewDayExercise = ReviewDay['day_exercises'][number]
export type ReviewPrescribedSet =
  ReviewDayExercise['exercise_prescriptions'][number]['prescribed_sets'][number]

const byPosition = (
  a: { position: number; id: string },
  b: { position: number; id: string },
) => a.position - b.position || a.id.localeCompare(b.id)

/** His block with its training days (no warm-up) and exercises, sorted. */
export async function fetchBlock(
  trainerId: string,
  blockId: string,
): Promise<{ id: string; name: string; days: ReviewDay[] } | null> {
  const { data, error } = await selectBlock(trainerId, blockId)
  if (error) fail(error)
  if (data === null) return null
  const days = data.training_days
    .filter((day) => day.kind === 'training')
    .sort(byPosition)
    .map((day) => ({
      ...day,
      day_exercises: [...day.day_exercises].sort(byPosition),
    }))
  return { id: data.id, name: data.name, days }
}

export const blockQuery = (trainerId: string, blockId: string) =>
  queryOptions({
    queryKey: reviewKeys.block(trainerId, blockId),
    queryFn: () => fetchBlock(trainerId, blockId),
    enabled: trainerId !== '' && blockId !== '',
  })

export type ReviewSession = Pick<
  Tables<'training_sessions'>,
  | 'id'
  | 'training_day_id'
  | 'program_week'
  | 'performed_on'
  | 'completed_at'
  | 'notes'
>
export type ReviewSetLogRow = Pick<
  Tables<'set_logs'>,
  | 'id'
  | 'training_session_id'
  | 'training_day_id'
  | 'day_exercise_id'
  | 'set_number'
  | 'reps'
  | 'weight_kg'
  | 'note'
>

/**
 * The athlete's sessions and set logs of a block's days, every week. Paged:
 * PostgREST returns at most 1000 rows per request, and a block's set logs
 * pass that in a few weeks.
 */
export async function fetchBlockLogs(
  athleteId: string,
  dayIds: readonly string[],
): Promise<{ sessions: ReviewSession[]; setLogs: ReviewSetLogRow[] }> {
  if (dayIds.length === 0) return { sessions: [], setLogs: [] }
  const days = [...dayIds]
  const [sessions, setLogs] = await Promise.all([
    readAll<ReviewSession>((from, to) =>
      supabase
        .from('training_sessions')
        .select(
          'id, training_day_id, program_week, performed_on, completed_at, notes',
        )
        .eq('athlete_id', athleteId)
        .in('training_day_id', days)
        .order('id')
        .range(from, to),
    ),
    readAll<ReviewSetLogRow>((from, to) =>
      supabase
        .from('set_logs')
        .select(
          'id, training_session_id, training_day_id, day_exercise_id, set_number, reps, weight_kg, note',
        )
        .eq('athlete_id', athleteId)
        .in('training_day_id', days)
        .order('id')
        .range(from, to),
    ),
  ])
  return { sessions, setLogs }
}

export function useBlockLogs(
  athleteId: string,
  blockId: string,
  dayIds: readonly string[],
) {
  const trainerId = useTrainerId()
  return useQuery({
    queryKey: reviewKeys.blockLogs(trainerId, athleteId, blockId),
    queryFn: () => fetchBlockLogs(athleteId, dayIds),
    enabled: trainerId !== '' && blockId !== '',
  })
}

// --- Diario --------------------------------------------------------------------

export type DailyRow = Pick<
  Tables<'daily_metrics'>,
  | 'id'
  | 'recorded_on'
  | 'fasted_weight_kg'
  | 'steps'
  | 'sleep_minutes'
  | 'stress'
>
export type WeeklyRow = Tables<'daily_metrics_weekly'>

/** The week's daily metrics, and the weekly averages up to that week (8). */
export async function fetchDailyWeek(
  athleteId: string,
  monday: string,
): Promise<{ days: DailyRow[]; weeks: WeeklyRow[] }> {
  const [days, weeks] = await Promise.all([
    supabase
      .from('daily_metrics')
      .select('id, recorded_on, fasted_weight_kg, steps, sleep_minutes, stress')
      .eq('athlete_id', athleteId)
      .gte('recorded_on', monday)
      .lte('recorded_on', addDays(monday, 6)),
    supabase
      .from('daily_metrics_weekly')
      .select('*')
      .eq('athlete_id', athleteId)
      .lte('week_starts_on', monday)
      .order('week_starts_on', { ascending: false })
      .limit(8),
  ])
  if (days.error) fail(days.error)
  if (weeks.error) fail(weeks.error)
  return { days: days.data, weeks: weeks.data }
}

export function useDailyWeek(athleteId: string, monday: string) {
  const trainerId = useTrainerId()
  return useQuery({
    queryKey: reviewKeys.dailyWeek(trainerId, athleteId, monday),
    queryFn: () => fetchDailyWeek(athleteId, monday),
    enabled: trainerId !== '',
  })
}

// --- Comidas -------------------------------------------------------------------

const MEAL_PLAN_TREE = `
  id, name, status, created_at,
  meals!meals_meal_plan_id_athlete_id_trainer_id_fkey(
    id, name, position, day_type, notes, created_at,
    meal_options!meal_options_meal_id_athlete_id_trainer_id_fkey(
      id, position, label, created_at,
      meal_option_items!meal_option_items_meal_option_id_athlete_id_trainer_id_fkey(
        id, position, amount, amount_unit, created_at,
        food:foods!meal_option_items_food_id_trainer_id_fkey(
          name, protein_g, carbs_g, fat_g, unit_grams
        )
      )
    )
  )
`

function selectMealPlans(trainerId: string, athleteId: string) {
  return supabase
    .from('meal_plans')
    .select(MEAL_PLAN_TREE)
    .eq('trainer_id', trainerId)
    .eq('athlete_id', athleteId)
    .neq('status', 'draft')
}

type RawPlan = NonNullable<
  Awaited<ReturnType<typeof selectMealPlans>>['data']
>[number]
export type ReviewMealPlan = RawPlan
export type ReviewMeal = RawPlan['meals'][number]

/** His non-draft meal plans for the athlete, trees in display order. */
export async function fetchMealPlans(
  trainerId: string,
  athleteId: string,
): Promise<ReviewMealPlan[]> {
  const { data, error } = await selectMealPlans(trainerId, athleteId)
  if (error) fail(error)
  return data.map((plan) => ({
    ...plan,
    meals: sortByDisplayOrder(plan.meals).map((meal) => ({
      ...meal,
      meal_options: sortByDisplayOrder(meal.meal_options).map((option) => ({
        ...option,
        meal_option_items: sortByDisplayOrder(option.meal_option_items),
      })),
    })),
  }))
}

export function useMealPlans(athleteId: string) {
  const trainerId = useTrainerId()
  return useQuery({
    queryKey: reviewKeys.mealPlans(trainerId, athleteId),
    queryFn: () => fetchMealPlans(trainerId, athleteId),
    enabled: trainerId !== '',
  })
}

export type ReviewMealLog = Pick<
  Tables<'meal_logs'>,
  'athlete_id' | 'meal_id' | 'logged_on' | 'meal_option_id'
>

/** The week's meal logs and session dates (for the automatic day type). */
export async function fetchMealWeek(
  athleteId: string,
  monday: string,
): Promise<{ logs: ReviewMealLog[]; sessions: { performed_on: string }[] }> {
  const sunday = addDays(monday, 6)
  const [logs, sessions] = await Promise.all([
    supabase
      .from('meal_logs')
      .select('athlete_id, meal_id, logged_on, meal_option_id')
      .eq('athlete_id', athleteId)
      .gte('logged_on', monday)
      .lte('logged_on', sunday),
    supabase
      .from('training_sessions')
      .select('performed_on')
      .eq('athlete_id', athleteId)
      .gte('performed_on', monday)
      .lte('performed_on', sunday),
  ])
  if (logs.error) fail(logs.error)
  if (sessions.error) fail(sessions.error)
  return { logs: logs.data, sessions: sessions.data }
}

export function useMealWeek(athleteId: string, monday: string) {
  const trainerId = useTrainerId()
  return useQuery({
    queryKey: reviewKeys.mealWeek(trainerId, athleteId, monday),
    queryFn: () => fetchMealWeek(athleteId, monday),
    enabled: trainerId !== '',
  })
}

// --- Check-ins -------------------------------------------------------------------

export type Checkin = Tables<'weekly_checkins'>

/** Every check-in of the athlete, newest first, and his reviews of them. */
export async function fetchCheckins(
  trainerId: string,
  athleteId: string,
): Promise<{ checkins: Checkin[]; reviews: ReviewMark[] }> {
  const rows = await readAll((from, to) =>
    supabase
      .from('weekly_checkins')
      .select('*, checkin_reviews(weekly_checkin_id, reviewed_at)')
      .eq('athlete_id', athleteId)
      .eq('checkin_reviews.trainer_id', trainerId)
      .order('week_starts_on', { ascending: false })
      .range(from, to),
  )
  return {
    checkins: rows,
    reviews: rows.flatMap((row) => row.checkin_reviews),
  }
}

export function useCheckins(athleteId: string) {
  const trainerId = useTrainerId()
  return useQuery({
    queryKey: reviewKeys.checkins(trainerId, athleteId),
    queryFn: () => fetchCheckins(trainerId, athleteId),
    enabled: trainerId !== '',
  })
}

/**
 * Marks a check-in as reviewed by him, as he was shown it: `seenUpdatedAt`
 * is the check-in's updated_at on screen. The server refuses with
 * `checkin_changed` when the athlete edited it since, and sets reviewed_at
 * itself.
 */
export async function markReviewed(input: {
  checkinId: string
  seenUpdatedAt: string
}): Promise<void> {
  ensureOnline()
  const { error } = await supabase.rpc('mark_checkin_reviewed', {
    p_weekly_checkin_id: input.checkinId,
    p_seen_updated_at: input.seenUpdatedAt,
  })
  if (error) fail(error)
}

// --- Medidas -------------------------------------------------------------------

export type Measurement = Tables<'body_measurements'>
export type AthleteProfile = Pick<
  Tables<'athlete_profiles'>,
  'sex' | 'height_cm' | 'long_term_goal' | 'short_term_goal'
>

/** Measurements (newest first), body fat per measurement, his profile row. */
export async function fetchMeasurements(athleteId: string): Promise<{
  measurements: Measurement[]
  bodyFat: Map<string, number | null>
  profile: AthleteProfile | null
}> {
  const [measurements, bodyFat, profile] = await Promise.all([
    supabase
      .from('body_measurements')
      .select('*')
      .eq('athlete_id', athleteId)
      .order('measured_on', { ascending: false }),
    supabase
      .from('body_fat_estimates')
      .select('body_measurement_id, body_fat_pct')
      .eq('athlete_id', athleteId),
    supabase
      .from('athlete_profiles')
      .select('sex, height_cm, long_term_goal, short_term_goal')
      .eq('athlete_id', athleteId)
      .maybeSingle(),
  ])
  if (measurements.error) fail(measurements.error)
  if (bodyFat.error) fail(bodyFat.error)
  if (profile.error) fail(profile.error)
  return {
    measurements: measurements.data,
    bodyFat: new Map(
      bodyFat.data.flatMap((row) =>
        row.body_measurement_id === null
          ? []
          : [[row.body_measurement_id, row.body_fat_pct] as const],
      ),
    ),
    profile: profile.data,
  }
}

export function useMeasurements(athleteId: string) {
  const trainerId = useTrainerId()
  return useQuery({
    queryKey: reviewKeys.measurements(trainerId, athleteId),
    queryFn: () => fetchMeasurements(athleteId),
    enabled: trainerId !== '',
  })
}

/** Inserts or updates the athlete's profile row (sex, height, goals). */
export async function saveAthleteProfile(input: {
  athleteId: string
  profile: AthleteProfile
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('athlete_profiles')
      .upsert(
        { athlete_id: input.athleteId, ...input.profile },
        { onConflict: 'athlete_id' },
      )
      .select('id:athlete_id'),
  )
}

// --- Corrections (update only, schema-v1 §5) -------------------------------------

type CorrectionTable = 'set_logs' | 'daily_metrics' | 'body_measurements'

export type Correction =
  | {
      table: 'set_logs'
      id: string
      fields: Pick<TablesUpdate<'set_logs'>, 'reps' | 'weight_kg' | 'note'>
    }
  | {
      table: 'daily_metrics'
      id: string
      fields: Pick<
        TablesUpdate<'daily_metrics'>,
        'fasted_weight_kg' | 'steps' | 'sleep_minutes' | 'stress'
      >
    }
  | {
      table: 'body_measurements'
      id: string
      fields: Omit<
        TablesUpdate<'body_measurements'>,
        'id' | 'athlete_id' | 'measured_on' | 'created_at' | 'updated_at'
      >
    }

/** Updates the given fields of one existing row; never inserts. */
export async function correct(correction: Correction): Promise<void> {
  ensureOnline()
  const table: CorrectionTable = correction.table
  checkOneRow(
    await supabase
      .from(table)
      .update(correction.fields)
      .eq('id', correction.id)
      .select('id'),
  )
}

/**
 * A mutation over one of the writes above that refreshes every review
 * query of this trainer once it has finished, failed or not (a failed
 * correction shows the stored value again).
 */
export function useReviewMutation<TInput>(
  write: (input: TInput) => Promise<void>,
) {
  const queryClient = useQueryClient()
  const trainerId = useTrainerId()
  return useMutation({
    mutationFn: write,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: reviewKeys.all(trainerId) }),
  })
}
