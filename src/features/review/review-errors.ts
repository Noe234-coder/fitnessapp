import { errorCode, isNetworkError } from '@/features/auth/auth-errors'

export type ReviewErrorKey =
  | 'review.errors.notSaved'
  | 'review.errors.forbidden'
  | 'review.errors.invalid'
  | 'errors.network'
  | 'errors.unknown'

/** A failed review request, carrying the i18n key of its message. */
export class ReviewError extends Error {
  readonly key: ReviewErrorKey

  constructor(key: ReviewErrorKey) {
    super(key)
    this.name = 'ReviewError'
    this.key = key
  }
}

/**
 * The i18n key for a failed correction, mark or profile save. RLS refuses
 * an athlete who is no longer active (42501); a check refuses a value out
 * of range (23514).
 */
export function reviewErrorKey(error: unknown): ReviewErrorKey {
  if (error instanceof ReviewError) return error.key
  if (isNetworkError(error)) return 'errors.network'
  const code = errorCode(error)
  if (code === '42501') return 'review.errors.forbidden'
  if (code === '23514') return 'review.errors.invalid'
  return 'errors.unknown'
}
