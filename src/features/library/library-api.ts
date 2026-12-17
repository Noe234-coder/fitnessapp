import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import { useAuth } from '@/features/auth/auth-context'
import type { Tables } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'

import { LibraryError, libraryErrorKey } from './library-errors'

// The trainer's own library: movement categories and exercises. Trainer
// screens are online only (CLAUDE.md), so these are plain requests through
// TanStack Query, with no outbox. RLS decides what may be read or written;
// every read is also filtered on trainer_id, because a trainer who is
// another trainer's athlete (D1) can read that trainer's library too.

export type MovementCategory = Pick<
  Tables<'movement_categories'>,
  'id' | 'name' | 'position' | 'archived_at'
>

export type Exercise = Pick<
  Tables<'exercises'>,
  | 'id'
  | 'name'
  | 'movement_category_id'
  | 'technique_notes'
  | 'video_url'
  | 'archived_at'
>

/** The editable fields of an exercise, already validated and trimmed. */
export type ExerciseInput = {
  name: string
  movementCategoryId: string | null
  techniqueNotes: string | null
  videoUrl: string | null
}

export const libraryKeys = {
  all: ['library'] as const,
  categories: (trainerId: string) =>
    ['library', 'categories', trainerId] as const,
  exercises: (trainerId: string) =>
    ['library', 'exercises', trainerId] as const,
}

const CATEGORY_COLUMNS = 'id, name, position, archived_at'
const EXERCISE_COLUMNS =
  'id, name, movement_category_id, technique_notes, video_url, archived_at'

function ensureOnline(): void {
  if (!navigator.onLine) throw new LibraryError('errors.network')
}

/** Throws a LibraryError unless the write touched exactly one row. */
function checkOneRow(result: {
  data: { id: string }[] | null
  error: unknown
}): void {
  if (result.error) throw new LibraryError(libraryErrorKey(result.error))
  if (result.data?.length !== 1) throw new LibraryError('errors.unknown')
}

// --- Reads -------------------------------------------------------------------

/** Every category of the trainer, archived ones included, in display order. */
export async function fetchCategories(
  trainerId: string,
): Promise<MovementCategory[]> {
  ensureOnline()
  const { data, error } = await supabase
    .from('movement_categories')
    .select(CATEGORY_COLUMNS)
    .eq('trainer_id', trainerId)
    .order('position')
    .order('name')
  if (error) throw new LibraryError(libraryErrorKey(error))
  return data
}

/**
 * Every exercise of the trainer, archived ones included (a plan can still
 * show an archived exercise's name). Filter with `visibleExercises`.
 */
export async function fetchExercises(trainerId: string): Promise<Exercise[]> {
  ensureOnline()
  const { data, error } = await supabase
    .from('exercises')
    .select(EXERCISE_COLUMNS)
    .eq('trainer_id', trainerId)
    .order('name')
  if (error) throw new LibraryError(libraryErrorKey(error))
  return data
}

export const categoriesQuery = (trainerId: string) =>
  queryOptions({
    queryKey: libraryKeys.categories(trainerId),
    queryFn: () => fetchCategories(trainerId),
    enabled: trainerId !== '',
  })

export const exercisesQuery = (trainerId: string) =>
  queryOptions({
    queryKey: libraryKeys.exercises(trainerId),
    queryFn: () => fetchExercises(trainerId),
    enabled: trainerId !== '',
  })

/** The signed-in trainer's id, or '' before the user is known. */
export function useTrainerId(): string {
  return useAuth().user?.id ?? ''
}

/** The signed-in trainer's categories (archived included). */
export function useCategories() {
  return useQuery(categoriesQuery(useTrainerId()))
}

/** The signed-in trainer's exercises (archived included). */
export function useExercises() {
  return useQuery(exercisesQuery(useTrainerId()))
}

// --- Category writes -----------------------------------------------------------

export async function createCategory(input: {
  trainerId: string
  name: string
  position: number
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('movement_categories')
      .insert({
        trainer_id: input.trainerId,
        name: input.name,
        position: input.position,
      })
      .select('id'),
  )
}

export async function renameCategory(input: {
  id: string
  name: string
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('movement_categories')
      .update({ name: input.name })
      .eq('id', input.id)
      .select('id'),
  )
}

/**
 * Writes new positions (from `moveUpdates`). One request per row: when one
 * fails the order may be left half-changed, which the next move repairs.
 */
export async function setCategoryPositions(
  updates: readonly { id: string; position: number }[],
): Promise<void> {
  ensureOnline()
  const results = await Promise.all(
    updates.map(({ id, position }) =>
      supabase
        .from('movement_categories')
        .update({ position })
        .eq('id', id)
        .select('id'),
    ),
  )
  results.forEach(checkOneRow)
}

/**
 * Archives or restores a category. A restored category goes to `position`
 * (the end of the list); restoring fails with duplicateName if an active
 * category already has its name.
 */
export async function setCategoryArchived(input: {
  id: string
  archived: boolean
  position?: number
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('movement_categories')
      .update(
        input.archived
          ? { archived_at: new Date().toISOString() }
          : {
              archived_at: null,
              ...(input.position === undefined
                ? {}
                : { position: input.position }),
            },
      )
      .eq('id', input.id)
      .select('id'),
  )
}

// --- Exercise writes -----------------------------------------------------------

function exerciseColumns(input: ExerciseInput) {
  return {
    name: input.name,
    movement_category_id: input.movementCategoryId,
    technique_notes: input.techniqueNotes,
    video_url: input.videoUrl,
  }
}

/** A new manual exercise (`source` 'manual'). */
export async function createExercise(input: {
  trainerId: string
  exercise: ExerciseInput
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('exercises')
      .insert({
        trainer_id: input.trainerId,
        source: 'manual',
        ...exerciseColumns(input.exercise),
      })
      .select('id'),
  )
}

export async function updateExercise(input: {
  id: string
  exercise: ExerciseInput
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('exercises')
      .update(exerciseColumns(input.exercise))
      .eq('id', input.id)
      .select('id'),
  )
}

/**
 * Archives or restores an exercise; exercises are never deleted from the
 * app. Restoring fails with duplicateName if an active exercise already has
 * its name.
 */
export async function setExerciseArchived(input: {
  id: string
  archived: boolean
}): Promise<void> {
  ensureOnline()
  checkOneRow(
    await supabase
      .from('exercises')
      .update({ archived_at: input.archived ? new Date().toISOString() : null })
      .eq('id', input.id)
      .select('id'),
  )
}

/**
 * A mutation over one of the writes above that refreshes the whole library
 * (`['library']`) once it has finished, failed or not (a failed position
 * write may have changed some rows). Its `error` is a LibraryError: show
 * `t(libraryErrorKey(error))`.
 */
export function useLibraryMutation<TInput>(
  write: (input: TInput) => Promise<void>,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: write,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: libraryKeys.all }),
  })
}
