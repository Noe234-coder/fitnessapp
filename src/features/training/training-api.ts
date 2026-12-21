import { queryOptions } from '@tanstack/react-query'

import { supabase } from '@/lib/supabase'

import type { LogsData, SessionRow, SetLogRow } from './logs-cache'
import { mondayOf, neededBlockIds } from './weeks'

// The athlete's reads (spec "Offline core"): the dates and statuses of all
// his non-draft mesocycles, the trees of the ones the phone needs (this
// week's block, the next one and the previous one: weeks.ts
// neededBlockIds), and his sessions and set logs for each of those. Their
// keys start with 'athlete' and include his user id, so they
// are persisted to IndexedDB (only for him) and shown offline at once
// (networkMode 'offlineFirst', set in lib/query-client.ts). Writes never go
// through here: they go through the outbox.

export const athleteKeys = {
  all: (userId: string) => ['athlete', userId] as const,
  plan: (userId: string) => ['athlete', userId, 'plan'] as const,
  logsAll: (userId: string) => ['athlete', userId, 'logs'] as const,
  logs: (userId: string, mesocycleId: string) =>
    ['athlete', userId, 'logs', mesocycleId] as const,
}

/** PostgREST returns at most this many rows per request (config.toml). */
const PAGE_SIZE = 1000

// Every child level has two FKs to its parent (D4); the embeds name the
// (parent_id, trainer_id, is_template) one, which every row satisfies.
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

function selectTrees(userId: string, ids: string[]) {
  return supabase
    .from('mesocycles')
    .select(BLOCK_TREE)
    .eq('athlete_id', userId)
    .in('id', ids)
}

type RawBlock = NonNullable<
  Awaited<ReturnType<typeof selectTrees>>['data']
>[number]
type RawDay = RawBlock['training_days'][number]

export type TrainingDay = RawDay
export type DayExercise = RawDay['day_exercises'][number]
export type Prescription = DayExercise['exercise_prescriptions'][number]
export type PrescribedSet = Prescription['prescribed_sets'][number]

/** A block as the athlete screens use it: dated, days split and sorted. */
export type Block = {
  id: string
  name: string
  starts_on: string
  status: string
  /** The warm-up day (D7), or null. */
  warmup: TrainingDay | null
  /** The training days, by position. */
  days: TrainingDay[]
}

function byPosition(
  a: { position: number; id: string },
  b: { position: number; id: string },
): number {
  return a.position - b.position || a.id.localeCompare(b.id)
}

function sortDay(day: RawDay): TrainingDay {
  return {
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
  }
}

export function toBlock(raw: RawBlock): Block | null {
  if (raw.starts_on === null) return null
  const days = raw.training_days.map(sortDay).sort(byPosition)
  return {
    id: raw.id,
    name: raw.name,
    starts_on: raw.starts_on,
    status: raw.status,
    warmup: days.find((day) => day.kind === 'warmup') ?? null,
    days: days.filter((day) => day.kind !== 'warmup'),
  }
}

/** A non-draft block without its tree: what "in effect" is decided on. */
export type BlockSummary = {
  id: string
  name: string
  starts_on: string | null
  status: string
}

/** What the athlete screens read: every block's summary, needed trees. */
export type AthletePlan = {
  summaries: BlockSummary[]
  /** The trees of neededBlockIds(summaries, this week), latest first. */
  blocks: Block[]
}

/**
 * His non-draft blocks (a handful of small rows: all of them, so the
 * candidates are always complete), then the trees of the ones needed.
 */
export async function fetchPlan(userId: string): Promise<AthletePlan> {
  const { data: summaries, error } = await supabase
    .from('mesocycles')
    .select('id, name, starts_on, status')
    .eq('athlete_id', userId)
    .neq('status', 'draft')
    .not('starts_on', 'is', null)
    .order('starts_on', { ascending: false })
  if (error) throw new Error(`blocks: ${error.code}`)
  const ids = neededBlockIds(summaries, mondayOf(new Date()))
  if (ids.length === 0) return { summaries, blocks: [] }
  const trees = await selectTrees(userId, ids)
  if (trees.error) throw new Error(`blocks: ${trees.error.code}`)
  const blocks = trees.data
    .map(toBlock)
    .filter((block) => block !== null)
    .sort((a, b) => b.starts_on.localeCompare(a.starts_on))
  return { summaries, blocks }
}

export const planQuery = (userId: string) =>
  queryOptions({
    queryKey: athleteKeys.plan(userId),
    queryFn: () => fetchPlan(userId),
    enabled: userId !== '',
  })

/** Reads every page of a query ordered by id. */
export async function readAll<T>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { code: string } | null }>,
): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1)
    if (error) throw new Error(`logs: ${error.code}`)
    rows.push(...(data ?? []))
    if ((data?.length ?? 0) < PAGE_SIZE) return rows
  }
}

/** His sessions and set logs of a block's training days, every week. */
export async function fetchLogs(
  userId: string,
  block: Block,
): Promise<LogsData> {
  const dayIds = block.days.map((day) => day.id)
  if (dayIds.length === 0) {
    return { mesocycleId: block.id, dayIds, sessions: [], setLogs: [] }
  }
  const [sessions, setLogs] = await Promise.all([
    readAll<SessionRow>((from, to) =>
      supabase
        .from('training_sessions')
        .select(
          'id, training_day_id, program_week, performed_on, completed_at, notes',
        )
        .eq('athlete_id', userId)
        .in('training_day_id', dayIds)
        .order('id')
        .range(from, to),
    ),
    readAll<SetLogRow>((from, to) =>
      supabase
        .from('set_logs')
        .select(
          'training_session_id, training_day_id, day_exercise_id, set_number, reps, weight_kg, note',
        )
        .eq('athlete_id', userId)
        .in('training_day_id', dayIds)
        .order('id')
        .range(from, to),
    ),
  ])
  return { mesocycleId: block.id, dayIds, sessions, setLogs }
}

export const logsQuery = (userId: string, block: Block) =>
  queryOptions({
    queryKey: athleteKeys.logs(userId, block.id),
    queryFn: () => fetchLogs(userId, block),
    enabled: userId !== '',
  })
