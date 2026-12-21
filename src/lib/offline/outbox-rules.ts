// The outbox's pure rules (docs/superpowers/specs/2026-12-17-athlete-training-
// design.md, "Offline core"): how a new change merges into a pending entry,
// which entries wait for a failed parent, how failed entries are grouped for
// the athlete, and how pending entries are shown on top of server data.

import type { WriteErrorReason } from './write-errors'

/**
 * The tables the outbox writes, with their natural keys (D12) and the
 * fields an athlete changes. Only `training_sessions` sends its `id` (a
 * UUID v5, the same on every device); every other row gets its id from the
 * server default and is identified by its natural key (upsertPayload).
 */
export const OUTBOX_TABLES = {
  training_sessions: {
    key: ['training_day_id', 'program_week'],
    /** Fields a re-created row must reset (see mergeChange). */
    mutable: ['completed_at', 'notes'],
    /** Other entries of the same group depend on this row existing. */
    parent: true,
    /** The patch's `id` is sent (and is the same on every device). */
    sendsId: true,
  },
  set_logs: {
    key: ['training_session_id', 'day_exercise_id', 'set_number'],
    mutable: ['reps', 'weight_kg', 'note'],
    parent: false,
    sendsId: false,
  },
  meal_logs: {
    key: ['athlete_id', 'meal_id', 'logged_on'],
    mutable: ['meal_option_id'],
    parent: false,
    sendsId: false,
  },
  daily_metrics: {
    key: ['athlete_id', 'recorded_on'],
    mutable: ['fasted_weight_kg', 'steps', 'sleep_minutes', 'stress'],
    parent: false,
    sendsId: false,
  },
  weekly_checkins: {
    key: ['athlete_id', 'week_starts_on'],
    mutable: [
      'training_adherence',
      'recovery',
      'can_progress',
      'energy',
      'motivation',
      'training_notes',
      'diet_adherence',
      'satiety',
      'diet_satisfaction',
      'diet_notes',
      'diet_missed_reason',
      'sleep_quality',
      'message_to_trainer',
    ],
    parent: false,
    sendsId: false,
  },
  body_measurements: {
    key: ['athlete_id', 'measured_on'],
    mutable: [
      'chest_cm',
      'biceps_left_cm',
      'biceps_right_cm',
      'upper_abdomen_cm',
      'navel_cm',
      'hip_cm',
      'glute_cm',
      'quad_left_cm',
      'quad_right_cm',
      'calf_left_cm',
      'calf_right_cm',
      'neck_cm',
    ],
    parent: false,
    sendsId: false,
  },
} as const satisfies Record<
  string,
  {
    key: readonly string[]
    mutable: readonly string[]
    parent: boolean
    sendsId: boolean
  }
>

export type OutboxTable = keyof typeof OUTBOX_TABLES

export type KeyValues = Record<string, string | number>

/**
 * Which screen a change comes from, to label its error group (dates are
 * local `YYYY-MM-DD`): "Torso, semana 3", "Comidas, 12 dic", "Diario, 12
 * dic", "Check-in, semana del 8 dic", "Medidas, 12 dic".
 */
export type OutboxContext =
  | { kind: 'session'; trainingDayId: string; programWeek: number }
  | { kind: 'meals'; date: string }
  | { kind: 'daily'; date: string }
  | { kind: 'checkin'; weekStartsOn: string }
  | { kind: 'measurements'; date: string }

/** A change the app asks the outbox to send. */
export type OutboxChange = {
  userId: string
  table: OutboxTable
  /** The natural key's values. */
  key: KeyValues
  op: 'upsert' | 'delete'
  /**
   * Upsert: the fields an insert needs (id, ownership columns) plus the
   * changed fields only. Never `updated_at`. Ignored for a delete.
   */
  patch: Record<string, unknown>
  /**
   * The parent row the change belongs to: the training session id for a
   * session and its sets; the row's own rowKey for a table with no parent
   * (standaloneChange).
   */
  group: string
  context: OutboxContext
}

export type NewOutboxEntry = OutboxChange & {
  id: string
  /** `table` + natural key: one entry per row. */
  rowKey: string
  createdAt: number
  attempts: number
  lastError: WriteErrorReason | null
  status: 'pending' | 'failed'
  /** Raised on every merge: a send only removes the revision it sent. */
  revision: number
}

/** A stored entry; `seq` (storage order) is the send order. */
export type OutboxEntry = NewOutboxEntry & { seq: number }

export function rowKey(table: OutboxTable, key: KeyValues): string {
  const values = OUTBOX_TABLES[table].key.map((column) => String(key[column]))
  return `${table}:${values.join('|')}`
}

/** A change to a row with no parent: its group is its own row key. */
export function standaloneChange(
  change: Omit<OutboxChange, 'group'>,
): OutboxChange {
  return { ...change, group: rowKey(change.table, change.key) }
}

/**
 * An entry stored before contexts had a `kind` (step 8: training only)
 * gets `kind: 'session'`; any other entry is returned as is.
 */
export function withContextKind(entry: OutboxEntry): OutboxEntry {
  // No context at all (never written by step 8): nothing to tag.
  if (!entry.context || 'kind' in entry.context) return entry
  const legacy = entry.context as { trainingDayId: string; programWeek: number }
  return { ...entry, context: { kind: 'session', ...legacy } }
}

/**
 * What an upsert sends: the changed fields plus the natural key. The
 * patch's `id` only for a table whose id is the same on every device
 * (`sendsId`): otherwise an upsert landing on a row created by another
 * device would rewrite its primary key. Entries stored before this rule
 * may hold a set log's `id`; it is dropped here.
 */
export function upsertPayload(entry: OutboxEntry): Record<string, unknown> {
  const fields = OUTBOX_TABLES[entry.table].sendsId
    ? entry.patch
    : Object.fromEntries(
        Object.entries(entry.patch).filter(([column]) => column !== 'id'),
      )
  return { ...fields, ...entry.key }
}

function nullMutableFields(table: OutboxTable): Record<string, null> {
  return Object.fromEntries(
    OUTBOX_TABLES[table].mutable.map((column) => [column, null]),
  )
}

/**
 * The entry after `change`, given the row's pending entry (if any):
 * - no entry: a new one;
 * - upsert + upsert: the patches merged, the later values winning;
 * - anything + delete: a delete;
 * - delete + upsert: an upsert that first resets the mutable fields, so a
 *   row re-created before the delete was sent never keeps its old values;
 * - delete + delete: unchanged.
 * A merged entry keeps its place, attempts and status (a failed entry is
 * never retried automatically).
 */
export function mergeChange(
  existing: OutboxEntry | undefined,
  change: OutboxChange,
  fresh: { id: string; now: number },
): NewOutboxEntry | OutboxEntry {
  if (!existing) {
    return {
      ...change,
      patch: change.op === 'delete' ? {} : change.patch,
      id: fresh.id,
      rowKey: rowKey(change.table, change.key),
      createdAt: fresh.now,
      attempts: 0,
      lastError: null,
      status: 'pending',
      revision: 0,
    }
  }
  if (existing.op === 'delete' && change.op === 'delete') return existing
  let patch: Record<string, unknown>
  if (change.op === 'delete') {
    patch = {}
  } else if (existing.op === 'delete') {
    patch = { ...nullMutableFields(change.table), ...change.patch }
  } else {
    patch = { ...existing.patch, ...change.patch }
  }
  return {
    ...existing,
    op: change.op,
    patch,
    context: change.context,
    revision: existing.revision + 1,
  }
}

function isParent(entry: OutboxEntry): boolean {
  return OUTBOX_TABLES[entry.table].parent
}

/** A child entry waits while its group's parent entry has failed. */
export function isHeld(entry: OutboxEntry, entries: OutboxEntry[]): boolean {
  if (isParent(entry)) return false
  return entries.some(
    (other) =>
      other.group === entry.group &&
      isParent(other) &&
      other.status === 'failed',
  )
}

/** Failed changes, as the athlete sees and handles them. */
export type ErrorGroup = {
  /** `group:<parent id>` or `entry:<entry id>`. */
  key: string
  context: OutboxContext
  entries: OutboxEntry[]
  reason: WriteErrorReason | null
}

/**
 * A failed parent and every entry of its group form one group; a failed
 * child whose parent did not fail is a group of its own.
 */
export function errorGroups(entries: OutboxEntry[]): ErrorGroup[] {
  const groups: ErrorGroup[] = []
  const failedParentGroups = new Set<string>()
  for (const entry of entries) {
    if (isParent(entry) && entry.status === 'failed') {
      failedParentGroups.add(entry.group)
      groups.push({
        key: `group:${entry.group}`,
        context: entry.context,
        entries: entries.filter((other) => other.group === entry.group),
        reason: entry.lastError,
      })
    }
  }
  for (const entry of entries) {
    if (
      !isParent(entry) &&
      entry.status === 'failed' &&
      !failedParentGroups.has(entry.group)
    ) {
      groups.push({
        key: `entry:${entry.id}`,
        context: entry.context,
        entries: [entry],
        reason: entry.lastError,
      })
    }
  }
  return groups
}

/** The entries an error group key stands for, among the current ones. */
export function entriesOfGroup(
  groupKey: string,
  entries: OutboxEntry[],
): OutboxEntry[] {
  if (groupKey.startsWith('group:')) {
    const group = groupKey.slice('group:'.length)
    return entries.filter((entry) => entry.group === group)
  }
  if (groupKey.startsWith('entry:')) {
    const id = groupKey.slice('entry:'.length)
    return entries.filter((entry) => entry.id === id)
  }
  return []
}

/**
 * Server rows of `table` with the pending entries applied on top, in send
 * order: an upsert updates the row with its natural key, or adds it (unset
 * mutable fields null); a delete removes it. Failed entries are applied too:
 * the athlete keeps seeing what he typed until he discards it.
 */
export function applyOverlay<T extends object>(
  rows: readonly T[],
  entries: readonly OutboxEntry[],
  table: OutboxTable,
): T[] {
  const keyColumns = OUTBOX_TABLES[table].key
  const result: T[] = [...rows]
  for (const entry of entries) {
    if (entry.table !== table) continue
    const matches = (row: T) =>
      keyColumns.every(
        (column) =>
          (row as Record<string, unknown>)[column] === entry.key[column],
      )
    const index = result.findIndex(matches)
    if (entry.op === 'delete') {
      if (index >= 0) result.splice(index, 1)
    } else if (index >= 0) {
      result[index] = { ...result[index], ...entry.patch } as T
    } else {
      result.push({
        ...nullMutableFields(table),
        ...entry.key,
        ...entry.patch,
      } as T)
    }
  }
  return result
}

/**
 * A cached list of `entry.table` rows after the server accepted `entry`:
 * the returned row (upsert) replaces the row with that natural key, or is
 * added; a delete removes it. For features that cache plain row lists.
 */
export function applySentRow<T extends object>(
  rows: readonly T[],
  entry: OutboxEntry,
  row: Record<string, unknown> | null,
): T[] {
  if (entry.op === 'delete') return applyOverlay(rows, [entry], entry.table)
  if (!row) return [...rows]
  const keyColumns = OUTBOX_TABLES[entry.table].key
  const matches = (candidate: T) =>
    keyColumns.every(
      (column) =>
        (candidate as Record<string, unknown>)[column] === entry.key[column],
    )
  const index = rows.findIndex(matches)
  const result = [...rows]
  if (index >= 0) result[index] = row as T
  else result.push(row as T)
  return result
}
