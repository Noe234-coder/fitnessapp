import { z } from 'zod'

import { parseReps } from './prescription'

// The set editor's form (React Hook Form + Zod): its values, its validation
// and the conversion to and from the sets of `save_prescription()`. Pure, so
// it is unit-tested.

export const TECHNIQUES = [
  'myo_reps',
  'rest_pause',
  'drop_set',
  'partials',
] as const
export type Technique = (typeof TECHNIQUES)[number]

export const EFFORTS = ['none', 'rir', 'failure'] as const
export type Effort = (typeof EFFORTS)[number]

/** One set as `save_prescription()` takes it (`p_sets` items). */
export type PrescribedSetInput = {
  target_reps_min: number
  target_reps_max: number
  is_per_side: boolean
  target_effort: 'rir' | 'failure' | null
  target_rir_min: number | null
  target_rir_max: number | null
  technique: Technique | null
  notes: string | null
}

/** A stored set, as the builder reads it. */
export type StoredSet = {
  set_number: number
  target_reps_min: number
  target_reps_max: number
  is_per_side: boolean
  target_effort: string | null
  target_rir_min: number | null
  target_rir_max: number | null
  technique: string | null
  notes: string | null
}

/** One row of the editor, as typed. */
export type SetRowValues = {
  /** "5/8", "20", "8/10 x lado" (parsed with `parseReps`). */
  reps: string
  perSide: boolean
  effort: Effort
  rirMin: string
  rirMax: string
  technique: Technique | 'none'
  notes: string
}

export type SetFormValues = {
  sets: SetRowValues[]
  onlyThisWeek: boolean
}

export type SetFormErrorKey =
  | 'builder.setEditor.errors.reps'
  | 'builder.setEditor.errors.rir'
  | 'builder.setEditor.errors.rirOrder'

/** The largest RIR the editor accepts. */
const MAX_RIR = 10

/** An RIR as typed: a whole number from 0 to 10, or null. */
function parseRir(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d{1,2}$/.test(trimmed)) return null
  const value = Number(trimmed)
  return value <= MAX_RIR ? value : null
}

/** A new day exercise's first set (D5): reps 8–12 at RIR 1–2. */
export function defaultSet(isWarmup: boolean): PrescribedSetInput {
  return {
    target_reps_min: 8,
    target_reps_max: 12,
    is_per_side: false,
    target_effort: isWarmup ? null : 'rir',
    target_rir_min: isWarmup ? null : 1,
    target_rir_max: isWarmup ? null : 2,
    technique: null,
    notes: null,
  }
}

function isTechnique(value: string | null): value is Technique {
  return (TECHNIQUES as readonly string[]).includes(value ?? '')
}

function rowFromSet(set: Omit<StoredSet, 'set_number'>): SetRowValues {
  const effort: Effort =
    set.target_effort === 'rir' || set.target_effort === 'failure'
      ? set.target_effort
      : 'none'
  return {
    reps:
      set.target_reps_min === set.target_reps_max
        ? String(set.target_reps_min)
        : `${set.target_reps_min}/${set.target_reps_max}`,
    perSide: set.is_per_side,
    effort,
    rirMin: set.target_rir_min === null ? '' : String(set.target_rir_min),
    rirMax: set.target_rir_max === null ? '' : String(set.target_rir_max),
    technique: isTechnique(set.technique) ? set.technique : 'none',
    notes: set.notes ?? '',
  }
}

/**
 * The editor's rows for the sets in effect for a week, in set order. With no
 * sets, one default set (`defaultSet`).
 */
export function rowsFromSets(
  sets: readonly StoredSet[],
  isWarmup: boolean,
): SetRowValues[] {
  if (sets.length === 0) return [rowFromSet(defaultSet(isWarmup))]
  return [...sets]
    .sort((a, b) => a.set_number - b.set_number)
    .map((set) => rowFromSet(set))
}

const rowSchema = z.object({
  reps: z.string(),
  perSide: z.boolean(),
  effort: z.enum(EFFORTS),
  rirMin: z.string(),
  rirMax: z.string(),
  technique: z.enum([...TECHNIQUES, 'none']),
  notes: z.string(),
})

/**
 * The editor's schema. Its output is what `save_prescription()` takes. On a
 * warm-up day (D7) every set is saved without an effort or a technique,
 * whatever the rows say. The messages are i18n keys (`SetFormErrorKey`).
 */
export function setFormSchema(isWarmup: boolean) {
  const row = rowSchema
    .superRefine((value, ctx) => {
      const issue = (path: keyof SetRowValues, message: SetFormErrorKey) =>
        ctx.addIssue({ code: 'custom', path: [path], message })

      if (parseReps(value.reps) === null) {
        issue('reps', 'builder.setEditor.errors.reps')
      }
      if (isWarmup || value.effort !== 'rir') return
      const min = parseRir(value.rirMin)
      const max = parseRir(value.rirMax)
      if (min === null) issue('rirMin', 'builder.setEditor.errors.rir')
      if (max === null) issue('rirMax', 'builder.setEditor.errors.rir')
      if (min !== null && max !== null && min > max) {
        issue('rirMax', 'builder.setEditor.errors.rirOrder')
      }
    })
    .transform((value): PrescribedSetInput => {
      // Valid here: the refinement above ran first.
      const reps = parseReps(value.reps) ?? { min: 1, max: 1, perSide: false }
      const effort = isWarmup || value.effort === 'none' ? null : value.effort
      const notes = value.notes.trim()
      return {
        target_reps_min: reps.min,
        target_reps_max: reps.max,
        is_per_side: value.perSide || reps.perSide,
        target_effort: effort,
        target_rir_min: effort === 'rir' ? parseRir(value.rirMin) : null,
        target_rir_max: effort === 'rir' ? parseRir(value.rirMax) : null,
        technique:
          effort === null || value.technique === 'none'
            ? null
            : value.technique,
        notes: notes === '' ? null : notes,
      }
    })

  return z.object({
    sets: z.array(row).min(1),
    onlyThisWeek: z.boolean(),
  })
}

export type SetFormOutput = z.output<ReturnType<typeof setFormSchema>>
