import { applyOverlay, type OutboxEntry } from '@/lib/offline/outbox-rules'

// The athlete's cached logs of one block, and the two ways the outbox
// changes what the screens show: pending entries drawn on top (overlay), and
// a sent entry's returned row written into the cache before the entry goes.

export type SessionRow = {
  id: string
  training_day_id: string
  program_week: number
  performed_on: string
  completed_at: string | null
  notes: string | null
}

/** A set log, known by its natural key (the client never uses its id). */
export type SetLogRow = {
  training_session_id: string
  training_day_id: string
  day_exercise_id: string
  set_number: number
  reps: number | null
  weight_kg: number | null
  note: string | null
}

export type LogsData = {
  mesocycleId: string
  /** The block's training days: which entries belong to this block. */
  dayIds: string[]
  sessions: SessionRow[]
  setLogs: SetLogRow[]
}

const SESSION_COLUMNS = [
  'id',
  'training_day_id',
  'program_week',
  'performed_on',
  'completed_at',
  'notes',
] as const

const SET_LOG_COLUMNS = [
  'training_session_id',
  'training_day_id',
  'day_exercise_id',
  'set_number',
  'reps',
  'weight_kg',
  'note',
] as const

function pick<T>(row: Record<string, unknown>, columns: readonly string[]): T {
  return Object.fromEntries(
    columns.map((column) => [column, row[column] ?? null]),
  ) as T
}

function belongsTo(data: LogsData, entry: OutboxEntry): boolean {
  return (
    entry.context.kind === 'session' &&
    data.dayIds.includes(entry.context.trainingDayId)
  )
}

/** The block's logs with the pending outbox entries applied on top. */
export function overlayLogs(
  data: LogsData,
  entries: readonly OutboxEntry[],
): LogsData {
  const mine = entries.filter((entry) => belongsTo(data, entry))
  if (mine.length === 0) return data
  return {
    ...data,
    sessions: applyOverlay(data.sessions, mine, 'training_sessions'),
    setLogs: applyOverlay(data.setLogs, mine, 'set_logs'),
  }
}

/**
 * The cache after the server accepted `entry`: the returned row (upsert)
 * replaces or adds the row with that natural key; a delete removes it.
 */
export function applySentEntry(
  data: LogsData,
  entry: OutboxEntry,
  row: Record<string, unknown> | null,
): LogsData {
  if (!belongsTo(data, entry)) return data
  const asEntry = (patch: Record<string, unknown>): OutboxEntry => ({
    ...entry,
    patch,
  })
  if (entry.table === 'training_sessions') {
    if (entry.op === 'delete' || !row) return data
    return {
      ...data,
      sessions: applyOverlay(
        data.sessions,
        [asEntry(pick(row, SESSION_COLUMNS))],
        'training_sessions',
      ),
    }
  }
  if (entry.op === 'delete') {
    return {
      ...data,
      setLogs: applyOverlay(data.setLogs, [entry], 'set_logs'),
    }
  }
  if (!row) return data
  return {
    ...data,
    setLogs: applyOverlay(
      data.setLogs,
      [asEntry(pick(row, SET_LOG_COLUMNS))],
      'set_logs',
    ),
  }
}
