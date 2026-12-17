import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import { moveUpdates } from '@/features/library/category-order'
import { useTrainerId } from '@/features/library/library-api'
import { supabase } from '@/lib/supabase'

import { BuilderError, builderErrorKey } from './builder-errors'
import { defaultSet, type PrescribedSetInput } from './set-form'

// The program builder's reads and writes (docs/schema-v1.md D4, D5, D7).
// Trainer screens are online only (CLAUDE.md): plain requests through
// TanStack Query, no outbox. RLS decides what may be read or written; reads
// are also filtered on trainer_id, because a trainer who is another
// trainer's athlete (D1) can read that trainer's plans for him.
//
// Single-row edits (names, positions, notes) are table writes; a
// prescription's sets are written by save_prescription(), in one transaction.

export const builderKeys = {
  all: ['builder'] as const,
  templates: (trainerId: string) =>
    ['builder', 'templates', trainerId] as const,
  mesocycle: (mesocycleId: string) =>
    ['builder', 'mesocycle', mesocycleId] as const,
}

function ensureOnline(): void {
  if (!navigator.onLine) throw new BuilderError('errors.network')
}

/** Throws a BuilderError unless the write touched exactly one row. */
function checkOneRow(result: {
  data: { id: string }[] | null
  error: unknown
}): void {
  if (result.error) throw new BuilderError(builderErrorKey(result.error))
  // RLS hides rows silently: zero rows means it is gone or not his.
  if (result.data?.length !== 1) {
    throw new BuilderError('builder.errors.notFound')
  }
}

// --- Reads -------------------------------------------------------------------

export type TemplateSummary = { id: string; name: string }

/** The trainer's templates (`athlete_id is null`), by name. */
export async function fetchTemplates(
  trainerId: string,
): Promise<TemplateSummary[]> {
  ensureOnline()
  const { data, error } = await supabase
    .from('mesocycles')
    .select('id, name')
    .eq('trainer_id', trainerId)
    .is('athlete_id', null)
  if (error) throw new BuilderError(builderErrorKey(error))
  return data.sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

export const templatesQuery = (trainerId: string) =>
  queryOptions({
    queryKey: builderKeys.templates(trainerId),
    queryFn: () => fetchTemplates(trainerId),
    enabled: trainerId !== '',
  })

export function useTemplates() {
  return useQuery(templatesQuery(useTrainerId()))
}

// Every child level has two FKs to its parent (D4); the embeds name the
// (parent_id, trainer_id, is_template) one, which every row satisfies.
const MESOCYCLE_TREE = `
  id, trainer_id, athlete_id, name, starts_on, status,
  athlete:profiles!mesocycles_athlete_id_fkey(full_name),
  training_days!training_days_mesocycle_id_template_fkey(
    id, name, position, kind,
    day_exercises!day_exercises_training_day_id_template_fkey(
      id, exercise_id, position, notes,
      exercise:exercises!day_exercises_exercise_id_trainer_id_fkey(name, archived_at),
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

async function selectMesocycleTree(trainerId: string, mesocycleId: string) {
  return supabase
    .from('mesocycles')
    .select(MESOCYCLE_TREE)
    .eq('id', mesocycleId)
    .eq('trainer_id', trainerId)
    .maybeSingle()
}

type RawTree = NonNullable<
  Awaited<ReturnType<typeof selectMesocycleTree>>['data']
>
type RawDay = RawTree['training_days'][number]
type RawDayExercise = RawDay['day_exercises'][number]
type RawPrescription = RawDayExercise['exercise_prescriptions'][number]

export type PrescribedSet = RawPrescription['prescribed_sets'][number]
export type Prescription = RawPrescription
export type DayExercise = RawDayExercise
export type TrainingDay = RawDay
export type MesocycleTree = RawTree

function byPosition(
  a: { position: number; id: string },
  b: { position: number; id: string },
): number {
  return a.position - b.position || a.id.localeCompare(b.id)
}

/**
 * Display order: the warm-up day first (D7), then the training days by
 * position; exercises by position; versions by from_week; sets by number.
 */
function sortTree(tree: RawTree): MesocycleTree {
  return {
    ...tree,
    training_days: [...tree.training_days]
      .sort(
        (a, b) =>
          Number(b.kind === 'warmup') - Number(a.kind === 'warmup') ||
          byPosition(a, b),
      )
      .map((day) => ({
        ...day,
        day_exercises: [...day.day_exercises].sort(byPosition).map((de) => ({
          ...de,
          exercise_prescriptions: [...de.exercise_prescriptions]
            .sort((a, b) => a.from_week - b.from_week)
            .map((version) => ({
              ...version,
              prescribed_sets: [...version.prescribed_sets].sort(
                (a, b) => a.set_number - b.set_number,
              ),
            })),
        })),
      })),
  }
}

/**
 * One of the trainer's mesocycles with its whole tree, or null when it does
 * not exist or is not his. Exercise names come with archived exercises too.
 */
export async function fetchMesocycle(
  trainerId: string,
  mesocycleId: string,
): Promise<MesocycleTree | null> {
  ensureOnline()
  const { data, error } = await selectMesocycleTree(trainerId, mesocycleId)
  if (error) throw new BuilderError(builderErrorKey(error))
  return data === null ? null : sortTree(data)
}

export const mesocycleQuery = (trainerId: string, mesocycleId: string) =>
  queryOptions({
    // Per trainer too: on a shared browser, a trainer signed in after another
    // must never be shown the other's cached tree while his own request runs.
    queryKey: [...builderKeys.mesocycle(mesocycleId), trainerId],
    queryFn: () => fetchMesocycle(trainerId, mesocycleId),
    enabled: trainerId !== '' && mesocycleId !== '',
  })

export function useMesocycle(mesocycleId: string) {
  return useQuery(mesocycleQuery(useTrainerId(), mesocycleId))
}

// --- Mesocycle writes ----------------------------------------------------------

/** A new template (no athlete, draft). Returns its id. */
export async function createMesocycle(input: {
  trainerId: string
  name: string
}): Promise<string> {
  ensureOnline()
  const { data, error } = await supabase
    .from('mesocycles')
    .insert({ trainer_id: input.trainerId, name: input.name })
    .select('id')
    .single()
  if (error) throw new BuilderError(builderErrorKey(error))
  return data.id
}

export async function renameMesocycle(input: {
  id: string
  name: string
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('mesocycles')
      .update({ name: input.name })
      .eq('id', input.id)
      .select('id'),
  )
}

/**
 * Deletes a mesocycle and its whole tree (cascade). Refused by the database
 * (hasLogs) once an athlete has logged a session of it.
 */
export async function deleteMesocycle(input: { id: string }): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase.from('mesocycles').delete().eq('id', input.id).select('id'),
  )
}

// --- Training day writes -------------------------------------------------------

/** The ownership columns copied down to every child row (D3, D4). */
type Owner = { trainer_id: string; athlete_id: string | null }

/**
 * Adds a training or warm-up day at `position`. A second warm-up day is
 * refused by the database (oneWarmup).
 */
export async function addTrainingDay(input: {
  mesocycle: Owner & { id: string }
  name: string
  kind: 'training' | 'warmup'
  position: number
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('training_days')
      .insert({
        trainer_id: input.mesocycle.trainer_id,
        athlete_id: input.mesocycle.athlete_id,
        mesocycle_id: input.mesocycle.id,
        name: input.name,
        kind: input.kind,
        position: input.position,
      })
      .select('id'),
  )
}

export async function renameTrainingDay(input: {
  id: string
  name: string
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('training_days')
      .update({ name: input.name })
      .eq('id', input.id)
      .select('id'),
  )
}

type Positioned = { id: string; position: number }

/**
 * Moves `rows[index]` one place up (-1) or down (1) by writing new positions
 * (`moveUpdates`: a swap, or a renumbering when positions tie). One request
 * per row: if one fails, the next move repairs the order.
 */
async function writePositions(
  table: 'training_days' | 'day_exercises',
  rows: readonly Positioned[],
  index: number,
  direction: -1 | 1,
): Promise<void> {
  ensureOnline()
  const updates = moveUpdates(rows, index, direction)
  const results = await Promise.all(
    updates.map(({ id, position }) =>
      supabase.from(table).update({ position }).eq('id', id).select('id'),
    ),
  )
  results.forEach(checkOneRow)
}

export async function moveTrainingDay(input: {
  days: readonly Positioned[]
  index: number
  direction: -1 | 1
}): Promise<void> {
  await writePositions(
    'training_days',
    input.days,
    input.index,
    input.direction,
  )
}

/**
 * Deletes a day with its exercises (cascade). Refused by the database
 * (hasLogs) once an athlete has logged a session of it.
 */
export async function deleteTrainingDay(input: { id: string }): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('training_days')
      .delete()
      .eq('id', input.id)
      .select('id'),
  )
}

// --- Day exercise writes -------------------------------------------------------

/**
 * Writes the sets of the version of a day exercise that starts at `week`
 * (D5), in one transaction: `save_prescription()` creates the version or
 * replaces its sets; with `onlyThisWeek`, week + 1 keeps the sets it had.
 */
export async function savePrescription(input: {
  dayExerciseId: string
  week: number
  sets: PrescribedSetInput[]
  onlyThisWeek: boolean
}): Promise<void> {
  ensureOnline()
  const { error } = await supabase.rpc('save_prescription', {
    p_day_exercise_id: input.dayExerciseId,
    p_week: input.week,
    p_sets: input.sets,
    p_only_this_week: input.onlyThisWeek,
  })
  if (error) throw new BuilderError(builderErrorKey(error))
}

/**
 * Adds a library exercise at the end of a day, with its week-1 version of one
 * default set (D5: every day exercise has one). Two requests: if the version
 * can't be written, the new day exercise is removed again, so the day is
 * never left with an exercise without sets.
 */
export async function addDayExercise(input: {
  day: Owner & { id: string; kind: string }
  exerciseId: string
  position: number
}): Promise<void> {
  ensureOnline()
  const { data, error } = await supabase
    .from('day_exercises')
    .insert({
      trainer_id: input.day.trainer_id,
      athlete_id: input.day.athlete_id,
      training_day_id: input.day.id,
      exercise_id: input.exerciseId,
      position: input.position,
    })
    .select('id')
    .single()
  if (error) throw new BuilderError(builderErrorKey(error))

  try {
    await savePrescription({
      dayExerciseId: data.id,
      week: 1,
      sets: [defaultSet(input.day.kind === 'warmup')],
      onlyThisWeek: false,
    })
  } catch (saveError) {
    // Best effort: if this fails too, the exercise shows without sets and
    // can be edited or deleted.
    await supabase.from('day_exercises').delete().eq('id', data.id)
    throw saveError
  }
}

export async function moveDayExercise(input: {
  exercises: readonly Positioned[]
  index: number
  direction: -1 | 1
}): Promise<void> {
  await writePositions(
    'day_exercises',
    input.exercises,
    input.index,
    input.direction,
  )
}

/** Coach notes for this program; blank clears them. */
export async function updateDayExerciseNotes(input: {
  id: string
  notes: string | null
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('day_exercises')
      .update({ notes: input.notes })
      .eq('id', input.id)
      .select('id'),
  )
}

/**
 * Deletes a day exercise with its versions and sets (cascade). Refused by the
 * database (hasLogs) once an athlete has logged a set of it.
 */
export async function deleteDayExercise(input: { id: string }): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('day_exercises')
      .delete()
      .eq('id', input.id)
      .select('id'),
  )
}

/**
 * A mutation over one of the writes above that refreshes every builder query
 * (`['builder']`) once it has finished, failed or not (a failed move may have
 * written some rows). Its `error` is a BuilderError: show
 * `t(builderErrorKey(error))`.
 */
export function useBuilderMutation<TInput, TResult = void>(
  write: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: write,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: builderKeys.all }),
  })
}
