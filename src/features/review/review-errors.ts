import { errorCode, isNetworkError } from '@/features/auth/auth-errors'

export type ReviewErrorKey =
  | 'review.errors.notSaved'
  | 'review.errors.checkinChanged'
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

function messageOf(error: unknown): string {
  return typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
    ? error.message
    : ''
}

/**
 * The i18n key for a failed correction, mark or profile save. RLS refuses
 * an athlete who is no longer active (42501); a check refuses a value out
 * of range (23514). `mark_checkin_reviewed()` raises `checkin_changed`
 * (the athlete edited the check-in after it was shown) or `not_found`.
 */
export function reviewErrorKey(error: unknown): ReviewErrorKey {
  if (error instanceof ReviewError) return error.key
  if (isNetworkError(error)) return 'errors.network'
  const message = messageOf(error)
  if (message === 'checkin_changed') return 'review.errors.checkinChanged'
  if (message === 'not_found') return 'review.errors.notSaved'
  const code = errorCode(error)
  if (code === '42501') return 'review.errors.forbidden'
  if (code === '23514') return 'review.errors.invalid'
  return 'errors.unknown'
}
