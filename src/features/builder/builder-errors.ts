import { errorCode, isNetworkError } from '@/features/auth/auth-errors'

export type BuilderErrorKey =
  | 'builder.errors.hasLogs'
  | 'builder.errors.oneWarmup'
  | 'builder.errors.notFound'
  | 'builder.errors.invalidRequest'
  | 'errors.network'
  | 'errors.unknown'

/** A failed builder request, carrying the i18n key of its message. */
export class BuilderError extends Error {
  readonly key: BuilderErrorKey

  constructor(key: BuilderErrorKey) {
    super(key)
    this.name = 'BuilderError'
    this.key = key
  }
}

function errorMessage(error: unknown): string {
  return typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
    ? error.message
    : ''
}

/**
 * The i18n key for a failed builder read or write.
 *
 * - 23503 (foreign key violation): the only one a builder write can cause is
 *   a delete of a mesocycle, training day or day exercise that athlete logs
 *   still point at (those FKs are `on delete no action`). The builder never
 *   inserts a reference to a row that may be gone: exercises are archived,
 *   never deleted.
 * - 23505 on `training_days_one_warmup_per_mesocycle_idx`: a second warm-up
 *   day (D7).
 * - P0001 with `not_found` / `invalid_request`: the stable codes raised by
 *   `save_prescription()` (and the other builder functions).
 */
export function builderErrorKey(error: unknown): BuilderErrorKey {
  if (error instanceof BuilderError) return error.key
  if (isNetworkError(error)) return 'errors.network'
  const code = errorCode(error)
  const message = errorMessage(error)
  if (code === '23503') return 'builder.errors.hasLogs'
  if (code === '23505' && message.includes('one_warmup')) {
    return 'builder.errors.oneWarmup'
  }
  if (code === 'P0001') {
    if (message === 'not_found') return 'builder.errors.notFound'
    if (message === 'invalid_request') return 'builder.errors.invalidRequest'
  }
  return 'errors.unknown'
}
