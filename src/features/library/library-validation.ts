import { z } from 'zod'

import type { ExerciseInput } from './library-api'

/** The longest exercise or category name the forms accept. */
export const NAME_MAX_LENGTH = 200

export type NameError = 'required' | 'tooLong'

const nameSchema = z.string().trim().min(1).max(NAME_MAX_LENGTH)

/** Only web links: the URL is rendered as a link, so no `javascript:`. */
const videoUrlSchema = z.url({ protocol: /^https?$/ })

/** A trimmed exercise or category name, or why it is not valid. */
export function parseLibraryName(
  raw: string,
): { name: string } | { error: NameError } {
  const parsed = nameSchema.safeParse(raw)
  if (parsed.success) return { name: parsed.data }
  return { error: raw.trim() === '' ? 'required' : 'tooLong' }
}

export type ExerciseFormValues = {
  name: string
  categoryId: string | null
  techniqueNotes: string
  videoUrl: string
}

export type ExerciseFormErrors = {
  name: NameError | null
  videoUrl: 'invalid' | null
}

/**
 * The exercise form's values, validated and trimmed (blank optional fields
 * become null), or the error of each field.
 */
export function parseExerciseForm(
  values: ExerciseFormValues,
): { exercise: ExerciseInput } | { errors: ExerciseFormErrors } {
  const name = parseLibraryName(values.name)
  const videoUrl = values.videoUrl.trim()
  const videoUrlValid =
    videoUrl === '' || videoUrlSchema.safeParse(videoUrl).success

  if ('error' in name || !videoUrlValid) {
    return {
      errors: {
        name: 'error' in name ? name.error : null,
        videoUrl: videoUrlValid ? null : 'invalid',
      },
    }
  }
  const techniqueNotes = values.techniqueNotes.trim()
  return {
    exercise: {
      name: name.name,
      movementCategoryId: values.categoryId,
      techniqueNotes: techniqueNotes === '' ? null : techniqueNotes,
      videoUrl: videoUrl === '' ? null : videoUrl,
    },
  }
}
