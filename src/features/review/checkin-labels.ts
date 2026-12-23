// Labels of the check-in answers (docs/schema-v1.md §4: English codes in
// the database, labels in i18n).

const ADHERENCE = {
  '100': 'review.checkins.codes.adherence.100',
  gt_80: 'review.checkins.codes.adherence.gt_80',
  gt_50: 'review.checkins.codes.adherence.gt_50',
  lt_50: 'review.checkins.codes.adherence.lt_50',
} as const

const LEVEL = {
  very_high: 'review.checkins.codes.level.very_high',
  high: 'review.checkins.codes.level.high',
  medium: 'review.checkins.codes.level.medium',
  low: 'review.checkins.codes.level.low',
} as const

const CODE_KEYS = {
  training_adherence: ADHERENCE,
  diet_adherence: ADHERENCE,
  recovery: {
    very_good: 'review.checkins.codes.recovery.very_good',
    good: 'review.checkins.codes.recovery.good',
    slight_soreness: 'review.checkins.codes.recovery.slight_soreness',
    heavy_soreness: 'review.checkins.codes.recovery.heavy_soreness',
  },
  can_progress: {
    yes_most: 'review.checkins.codes.canProgress.yes_most',
    yes_some: 'review.checkins.codes.canProgress.yes_some',
    few: 'review.checkins.codes.canProgress.few',
    none: 'review.checkins.codes.canProgress.none',
  },
  energy: LEVEL,
  motivation: LEVEL,
  diet_satisfaction: LEVEL,
  sleep_quality: {
    excellent: 'review.checkins.codes.sleep.excellent',
    good: 'review.checkins.codes.sleep.good',
    fair: 'review.checkins.codes.sleep.fair',
    poor: 'review.checkins.codes.sleep.poor',
  },
  satiety: {
    '1': 'review.checkins.codes.satiety.1',
    '2': 'review.checkins.codes.satiety.2',
    '3': 'review.checkins.codes.satiety.3',
    '4': 'review.checkins.codes.satiety.4',
    '5': 'review.checkins.codes.satiety.5',
  },
} as const

export type CodedColumn = keyof typeof CODE_KEYS
type CodeKey = {
  [C in CodedColumn]: (typeof CODE_KEYS)[C][keyof (typeof CODE_KEYS)[C]]
}[CodedColumn]

/** The i18n key of a coded answer, or null (empty or unknown code). */
export function answerKey(
  column: CodedColumn,
  value: string | number | null,
): CodeKey | null {
  if (value === null) return null
  const keys: Record<string, CodeKey> = CODE_KEYS[column]
  const code = String(value)
  return Object.hasOwn(keys, code) ? (keys[code] ?? null) : null
}

export function isCodedColumn(column: string): column is CodedColumn {
  return Object.hasOwn(CODE_KEYS, column)
}

export type CheckinQuestion =
  CodedColumn | 'training_notes' | 'diet_notes' | 'diet_missed_reason'

/** The questions in the order of his form, by section. */
export const CHECKIN_SECTIONS = [
  {
    title: 'review.checkins.sections.training',
    columns: [
      'training_adherence',
      'recovery',
      'can_progress',
      'energy',
      'motivation',
      'training_notes',
    ],
  },
  {
    title: 'review.checkins.sections.nutrition',
    columns: [
      'diet_adherence',
      'satiety',
      'diet_satisfaction',
      'diet_notes',
      'diet_missed_reason',
    ],
  },
  {
    title: 'review.checkins.sections.rest',
    columns: ['sleep_quality'],
  },
] as const satisfies readonly {
  title: string
  columns: readonly CheckinQuestion[]
}[]
