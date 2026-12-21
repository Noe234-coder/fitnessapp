// The weekly check-in's questions and answers (docs/schema-v1.md D11, §4
// "weekly_checkins"), and how the device draft becomes what is sent (spec
// "Draft, then send"). Fixed answers are English codes, best first; their
// labels live in i18n (`checkin.answers.<list>.<code>`).

export type ChoiceField =
  | 'training_adherence'
  | 'recovery'
  | 'can_progress'
  | 'energy'
  | 'motivation'
  | 'diet_adherence'
  | 'diet_satisfaction'
  | 'sleep_quality'

export type TextField =
  'training_notes' | 'diet_notes' | 'diet_missed_reason' | 'message_to_trainer'

export type AnswerField = ChoiceField | TextField | 'satiety'

export type CheckinAnswers = Record<ChoiceField | TextField, string | null> & {
  satiety: number | null
}

/** The i18n list a choice's labels come from. */
export type AnswerList =
  'adherence' | 'recovery' | 'progress' | 'level' | 'sleep'

export type Question =
  | {
      kind: 'choice'
      field: ChoiceField
      list: AnswerList
      codes: readonly string[]
    }
  | { kind: 'satiety'; field: 'satiety'; values: readonly number[] }
  | { kind: 'text'; field: TextField }

export type QuestionGroup = {
  id: 'training' | 'nutrition' | 'rest' | 'message'
  questions: readonly Question[]
}

const ADHERENCE = ['100', 'gt_80', 'gt_50', 'lt_50'] as const
const LEVEL = ['very_high', 'high', 'medium', 'low'] as const

/** The FORMULARIO questions, in its order, grouped. */
export const CHECKIN_GROUPS: readonly QuestionGroup[] = [
  {
    id: 'training',
    questions: [
      {
        kind: 'choice',
        field: 'training_adherence',
        list: 'adherence',
        codes: ADHERENCE,
      },
      {
        kind: 'choice',
        field: 'recovery',
        list: 'recovery',
        codes: ['very_good', 'good', 'slight_soreness', 'heavy_soreness'],
      },
      {
        kind: 'choice',
        field: 'can_progress',
        list: 'progress',
        codes: ['yes_most', 'yes_some', 'few', 'none'],
      },
      { kind: 'choice', field: 'energy', list: 'level', codes: LEVEL },
      { kind: 'choice', field: 'motivation', list: 'level', codes: LEVEL },
      { kind: 'text', field: 'training_notes' },
    ],
  },
  {
    id: 'nutrition',
    questions: [
      {
        kind: 'choice',
        field: 'diet_adherence',
        list: 'adherence',
        codes: ADHERENCE,
      },
      { kind: 'satiety', field: 'satiety', values: [1, 2, 3, 4, 5] },
      {
        kind: 'choice',
        field: 'diet_satisfaction',
        list: 'level',
        codes: LEVEL,
      },
      { kind: 'text', field: 'diet_notes' },
      { kind: 'text', field: 'diet_missed_reason' },
    ],
  },
  {
    id: 'rest',
    questions: [
      {
        kind: 'choice',
        field: 'sleep_quality',
        list: 'sleep',
        codes: ['excellent', 'good', 'fair', 'poor'],
      },
    ],
  },
  { id: 'message', questions: [{ kind: 'text', field: 'message_to_trainer' }] },
]

export const EMPTY_ANSWERS: CheckinAnswers = {
  training_adherence: null,
  recovery: null,
  can_progress: null,
  energy: null,
  motivation: null,
  training_notes: null,
  diet_adherence: null,
  satiety: null,
  diet_satisfaction: null,
  diet_notes: null,
  diet_missed_reason: null,
  sleep_quality: null,
  message_to_trainer: null,
}

const FIELDS = Object.keys(EMPTY_ANSWERS) as AnswerField[]

const TEXT_FIELDS: ReadonlySet<AnswerField> = new Set<AnswerField>([
  'training_notes',
  'diet_notes',
  'diet_missed_reason',
  'message_to_trainer',
])

/** Longest text answer (client only: the column has no limit). */
export const MAX_TEXT_LENGTH = 2000

/** The device draft (Dexie `drafts`, kind `checkin`, key = week Monday). */
export type CheckinDraft = {
  /**
   * 'new': started with no row for the week; 'sent': edits of a row.
   * Informational: what is sent depends on whether a row exists now
   * (draftPatch).
   */
  startedFrom: 'new' | 'sent'
  /** The answers touched on this device, texts as typed. */
  answers: Partial<CheckinAnswers>
}

/** Trimmed, at most MAX_TEXT_LENGTH characters; empty is null. */
export function normalizeText(text: string | null): string | null {
  const trimmed = (text ?? '').trim().slice(0, MAX_TEXT_LENGTH).trim()
  return trimmed === '' ? null : trimmed
}

/** "¿Por qué no?" is asked only below 100% diet adherence. */
export function showMissedReason(dietAdherence: string | null): boolean {
  return dietAdherence !== null && dietAdherence !== '100'
}

/** The answer columns of a row (any extra columns are dropped). */
export function answersOf(row: CheckinAnswers): CheckinAnswers {
  return Object.fromEntries(
    FIELDS.map((field) => [field, row[field] ?? null]),
  ) as CheckinAnswers
}

/** What the form shows: the row (if any) with the draft on top. */
export function displayAnswers(
  row: CheckinAnswers | null,
  draft: CheckinDraft | null,
): CheckinAnswers {
  return {
    ...EMPTY_ANSWERS,
    ...(row ? answersOf(row) : {}),
    ...(draft?.answers ?? {}),
  }
}

/**
 * The draft after one answer changes; a new draft starts from the row.
 * While no row exists for the week, a cleared answer (null or empty text)
 * is removed from the draft instead of kept as null: then a row arriving
 * later from another device shows its value, and only an answer cleared
 * after that is sent as null (draftPatch).
 */
export function withAnswer<F extends AnswerField>(
  draft: CheckinDraft | null,
  row: CheckinAnswers | null,
  field: F,
  value: CheckinAnswers[F],
): CheckinDraft {
  const answers: Partial<CheckinAnswers> = { ...(draft?.answers ?? {}) }
  if (row === null && (value === null || value === '')) delete answers[field]
  else answers[field] = value
  return { startedFrom: draft?.startedFrom ?? (row ? 'sent' : 'new'), answers }
}

/**
 * Whether the draft is worth keeping: a touched field whose raw value (as
 * typed, not trimmed) differs from the row. So "Bien " typed after a sent
 * "Bien" stays in the draft while the athlete goes on writing, although it
 * would send nothing yet.
 */
export function draftDiffers(
  draft: CheckinDraft,
  row: CheckinAnswers | null,
): boolean {
  return Object.entries(draft.answers).some(
    ([field, value]) =>
      (value ?? null) !== (row?.[field as AnswerField] ?? null),
  )
}

function normalized(answers: Partial<CheckinAnswers>): Partial<CheckinAnswers> {
  const result: Record<string, unknown> = {}
  for (const [field, value] of Object.entries(answers)) {
    result[field] = TEXT_FIELDS.has(field as AnswerField)
      ? normalizeText(value as string | null)
      : value
  }
  return result as Partial<CheckinAnswers>
}

/**
 * What "Enviar" / "Guardar cambios" writes, texts normalised:
 * - no row for the week yet: the answered fields only (never a null), so a
 *   first send from a phone that hasn't seen another device's row erases
 *   nothing;
 * - a row exists (sent from here or from another device): the touched
 *   fields that differ from it, nulls included (withAnswer keeps a null
 *   only for an answer cleared while the row was shown).
 * The missed reason counts only while it is asked (showMissedReason): with
 * a row, a hidden one is sent as null if the row has one.
 */
export function draftPatch(
  draft: CheckinDraft,
  row: CheckinAnswers | null,
): Partial<CheckinAnswers> {
  const answers = normalized(draft.answers)
  const adherence =
    'diet_adherence' in answers
      ? (answers.diet_adherence ?? null)
      : (row?.diet_adherence ?? null)
  if (!showMissedReason(adherence)) {
    if (row === null) delete answers.diet_missed_reason
    else answers.diet_missed_reason = null
  }
  const patch: Record<string, unknown> = {}
  for (const [field, value] of Object.entries(answers)) {
    if (row === null) {
      if (value !== null && value !== undefined) patch[field] = value
    } else if (value !== (row[field as AnswerField] ?? null)) {
      patch[field] = value
    }
  }
  return patch as Partial<CheckinAnswers>
}

/**
 * The draft once `sent` is in the outbox: the answers sent go (the overlay
 * row now shows them); an answer changed while the send was being stored
 * stays, as a draft. Null when nothing is left.
 */
export function draftAfterSend(
  current: CheckinDraft | null,
  sent: CheckinDraft,
): CheckinDraft | null {
  if (!current) return null
  const answers = Object.fromEntries(
    Object.entries(current.answers).filter(
      ([field, value]) =>
        !(field in sent.answers) ||
        sent.answers[field as AnswerField] !== value,
    ),
  ) as Partial<CheckinAnswers>
  return Object.keys(answers).length > 0 ? { ...current, answers } : null
}

/** Whether any answer is set (blank texts don't count). */
export function hasAnswers(answers: Partial<CheckinAnswers>): boolean {
  return Object.values(normalized(answers)).some(
    (value) => value !== null && value !== undefined,
  )
}

const SUMMARY = [
  'training_adherence',
  'diet_adherence',
  'energy',
  'sleep_quality',
] as const satisfies readonly ChoiceField[]

export type SummaryField = (typeof SUMMARY)[number]

/** The answers the history's one-line summary shows, when answered. */
export function summaryFields(
  answers: CheckinAnswers,
): { field: SummaryField; value: string }[] {
  return SUMMARY.flatMap((field) => {
    const value = answers[field]
    return value === null ? [] : [{ field, value }]
  })
}
