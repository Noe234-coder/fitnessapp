import { errorCode, isNetworkError } from '@/features/auth/auth-errors'

export type AthletesErrorKey =
  | 'athletes.errors.notFound'
  | 'athletes.errors.invalidRequest'
  | 'athletes.errors.forbidden'
  | 'athletes.errors.otherActive'
  | 'errors.network'
  | 'errors.unknown'

/** A failed athletes request, carrying the i18n key of its message. */
export class AthletesError extends Error {
  readonly key: AthletesErrorKey

  constructor(key: AthletesErrorKey) {
    super(key)
    this.name = 'AthletesError'
    this.key = key
  }
}

/**
 * The stable codes `copy_mesocycle()` and `activate_mesocycle()` raise as
 * their message (supabase/migrations/…_create_builder_functions.sql).
 */
const RPC_ERROR_KEYS = {
  not_found: 'athletes.errors.notFound',
  invalid_request: 'athletes.errors.invalidRequest',
} as const

function messageOf(error: unknown): string {
  return typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
    ? error.message
    : ''
}

/**
 * The i18n key for a failed read, copy or activation. RLS refuses a copy to
 * someone who is no longer one of his active athletes (42501). The "other
 * active block" case (23505) only means that on activation, so
 * `activateMesocycle` maps it itself before calling this.
 */
export function athletesErrorKey(error: unknown): AthletesErrorKey {
  if (error instanceof AthletesError) return error.key
  if (isNetworkError(error)) return 'errors.network'
  const message = messageOf(error)
  if (Object.hasOwn(RPC_ERROR_KEYS, message)) {
    return RPC_ERROR_KEYS[message as keyof typeof RPC_ERROR_KEYS]
  }
  if (errorCode(error) === '42501') return 'athletes.errors.forbidden'
  return 'errors.unknown'
}

/**
 * The i18n key for a failed `activate_mesocycle()`. The function archives
 * the athlete's active block before activating this one, but it runs as the
 * trainer: an active block he can't see (another trainer's, e.g. the
 * athlete's previous one) stays, and the one-active-per-athlete index
 * refuses the activation (23505).
 */
export function activateErrorKey(error: unknown): AthletesErrorKey {
  if (!(error instanceof AthletesError) && errorCode(error) === '23505') {
    return 'athletes.errors.otherActive'
  }
  return athletesErrorKey(error)
}
