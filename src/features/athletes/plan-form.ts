import { z } from 'zod'

import { isMonday } from './next-monday'

/** The longest block or template name the form accepts. */
export const PLAN_NAME_MAX_LENGTH = 200

export type PlanFormValues = {
  /** The mesocycle to copy: the chosen template, or the block itself. */
  sourceId: string
  name: string
  /** `YYYY-MM-DD`, as a date input gives it. */
  startsOn: string
}

export type PlanFormErrors = {
  sourceId: 'required' | null
  name: 'required' | 'tooLong' | null
  startsOn: 'required' | 'notMonday' | null
}

const nameSchema = z.string().trim().min(1).max(PLAN_NAME_MAX_LENGTH)

/**
 * The assign/copy form's values, validated and trimmed, or the error of each
 * field. The start date is required here (an athlete's block can only be
 * activated with one) and must be a Monday (D6).
 */
export function parsePlanForm(
  input: PlanFormValues,
): { values: PlanFormValues } | { errors: PlanFormErrors } {
  const name = nameSchema.safeParse(input.name)
  const startsOn = input.startsOn.trim()
  const errors: PlanFormErrors = {
    sourceId: input.sourceId === '' ? 'required' : null,
    name: name.success
      ? null
      : input.name.trim() === ''
        ? 'required'
        : 'tooLong',
    startsOn:
      startsOn === '' ? 'required' : isMonday(startsOn) ? null : 'notMonday',
  }
  if (errors.sourceId || errors.name || errors.startsOn || !name.success) {
    return { errors }
  }
  return { values: { sourceId: input.sourceId, name: name.data, startsOn } }
}
