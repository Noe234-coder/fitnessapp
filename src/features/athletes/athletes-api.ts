import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import { useTrainerId } from '@/features/library/library-api'
import type { Database, Tables } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'

import { toAthleteList, type AthleteSummary } from './athlete-list'
import {
  activateErrorKey,
  AthletesError,
  athletesErrorKey,
} from './athletes-errors'

// The trainer's athletes and their mesocycles, and the two multi-row writes
// of this screen (copy, activation), which are SQL functions (one
// transaction each). Trainer screens are online only (CLAUDE.md): plain
// requests through TanStack Query, no outbox. RLS decides what may be read
// or written; every read is also filtered on trainer_id, because a trainer
// who is another trainer's athlete (D1) can read that trainer's rows too.

export type { AthleteSummary } from './athlete-list'

export type Mesocycle = Pick<
  Tables<'mesocycles'>,
  'id' | 'name' | 'status' | 'starts_on'
>

export const athletesKeys = {
  all: ['athletes'] as const,
  list: (trainerId: string) => ['athletes', 'list', trainerId] as const,
  mesocycles: (trainerId: string, athleteId: string) =>
    ['athletes', 'mesocycles', trainerId, athleteId] as const,
  templates: (trainerId: string) =>
    ['athletes', 'templates', trainerId] as const,
}

const MESOCYCLE_COLUMNS = 'id, name, status, starts_on'

function ensureOnline(): void {
  if (!navigator.onLine) throw new AthletesError('errors.network')
}

function fail(error: unknown): never {
  throw new AthletesError(athletesErrorKey(error))
}

// --- Reads -------------------------------------------------------------------

/**
 * His active athletes (`trainer_athletes` rows with `ended_at` null), with
 * their names; himself included when he is self-linked.
 */
export async function fetchAthletes(
  trainerId: string,
): Promise<AthleteSummary[]> {
  ensureOnline()
  const links = await supabase
    .from('trainer_athletes')
    .select('athlete_id')
    .eq('trainer_id', trainerId)
    .is('ended_at', null)
  if (links.error) fail(links.error)

  const ids = links.data.map((row) => row.athlete_id)
  if (ids.length === 0) return []

  const profiles = await supabase
    .from('profiles')
    .select('id, full_name')
    .in('id', ids)
  if (profiles.error) fail(profiles.error)

  return toAthleteList(trainerId, ids, profiles.data)
}

/**
 * One athlete's mesocycles of this trainer (another trainer's blocks for
 * the same athlete are not his to see): undated drafts first, then the
 * latest start first.
 */
export async function fetchAthleteMesocycles(
  trainerId: string,
  athleteId: string,
): Promise<Mesocycle[]> {
  ensureOnline()
  const { data, error } = await supabase
    .from('mesocycles')
    .select(MESOCYCLE_COLUMNS)
    .eq('trainer_id', trainerId)
    .eq('athlete_id', athleteId)
    .order('starts_on', { ascending: false, nullsFirst: true })
    .order('created_at', { ascending: false })
  if (error) fail(error)
  return data
}

/** His templates (mesocycles with no athlete), by name. */
export async function fetchTemplates(trainerId: string): Promise<Mesocycle[]> {
  ensureOnline()
  const { data, error } = await supabase
    .from('mesocycles')
    .select(MESOCYCLE_COLUMNS)
    .eq('trainer_id', trainerId)
    .is('athlete_id', null)
    .order('name')
  if (error) fail(error)
  return data
}

export const athletesQuery = (trainerId: string) =>
  queryOptions({
    queryKey: athletesKeys.list(trainerId),
    queryFn: () => fetchAthletes(trainerId),
    enabled: trainerId !== '',
  })

export const athleteMesocyclesQuery = (trainerId: string, athleteId: string) =>
  queryOptions({
    queryKey: athletesKeys.mesocycles(trainerId, athleteId),
    queryFn: () => fetchAthleteMesocycles(trainerId, athleteId),
    enabled: trainerId !== '' && athleteId !== '',
  })

export const templatesQuery = (trainerId: string) =>
  queryOptions({
    queryKey: athletesKeys.templates(trainerId),
    queryFn: () => fetchTemplates(trainerId),
    enabled: trainerId !== '',
  })

/** The signed-in trainer's active athletes. */
export function useAthletes() {
  return useQuery(athletesQuery(useTrainerId()))
}

/** One athlete's mesocycles of the signed-in trainer. */
export function useAthleteMesocycles(athleteId: string) {
  return useQuery(athleteMesocyclesQuery(useTrainerId(), athleteId))
}

/** The signed-in trainer's templates. */
export function useTemplates() {
  return useQuery(templatesQuery(useTrainerId()))
}

// --- Writes --------------------------------------------------------------------

/** The arguments of `public.copy_mesocycle()` as the function takes them. */
type CopyMesocycleArgs = {
  source_id: string
  /** Null makes a template. */
  target_athlete_id: string | null
  new_name: string
  /** `YYYY-MM-DD`, a Monday; null for a template. */
  new_starts_on: string | null
}

function rpcCopyMesocycle(args: CopyMesocycleArgs) {
  // `supabase gen types` types every function argument as non-null, but the
  // function takes null for target_athlete_id and new_starts_on (a
  // template). This cast is the one place that passes null through.
  return supabase.rpc(
    'copy_mesocycle',
    args as Database['public']['Functions']['copy_mesocycle']['Args'],
  )
}

/**
 * Deep-copies one of his mesocycles into a new draft: to an athlete
 * (`targetAthleteId`, starting on `startsOn`, a Monday) or to a template
 * (`targetAthleteId` and `startsOn` null). Returns the new mesocycle's id.
 */
export async function copyMesocycle(input: {
  sourceId: string
  targetAthleteId: string | null
  name: string
  startsOn: string | null
}): Promise<string> {
  ensureOnline()
  const { data, error } = await rpcCopyMesocycle({
    source_id: input.sourceId,
    target_athlete_id: input.targetAthleteId,
    new_name: input.name,
    new_starts_on: input.startsOn,
  })
  if (error) fail(error)
  return data
}

/**
 * Makes one of his athlete's mesocycles (with a start date) the athlete's
 * active one; the current active one is archived in the same transaction.
 */
export async function activateMesocycle(id: string): Promise<void> {
  ensureOnline()
  const { error } = await supabase.rpc('activate_mesocycle', {
    p_mesocycle_id: id,
  })
  if (error) throw new AthletesError(activateErrorKey(error))
}

/**
 * A mutation over one of the writes above that refreshes every athletes
 * query (`['athletes']`) once it has finished, failed or not. Its `error` is
 * an AthletesError: show `t(athletesErrorKey(error))`.
 */
export function useAthletesMutation<TInput, TResult>(
  write: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: write,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: athletesKeys.all }),
  })
}
