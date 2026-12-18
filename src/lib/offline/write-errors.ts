// Which failed writes the outbox retries (spec "Errors", CLAUDE.md
// "Offline"): what the network or the server caused is retried at the next
// trigger; what the database refused is marked failed and never retried
// automatically.

export type WriteErrorReason =
  /** No answer: no connection, a timeout, an aborted request. */
  | 'network'
  /** 5xx, 408 (timeout) or 429 (rate limited). */
  | 'server'
  /** 401: an expired access token, refreshed by supabase-js meanwhile. */
  | 'auth'
  /** 42501: refused by RLS (e.g. the athlete's link ended). */
  | 'rls'
  /** 23xxx: a constraint (check, unique, foreign key). */
  | 'constraint'
  /** Any other 4xx (408 and 429 are retried, as 'server'). */
  | 'rejected'
  /** The request succeeded but wrote no row: RLS hid it. */
  | 'no_row'

export type WriteErrorClass = { retry: boolean; reason: WriteErrorReason }

/** Thrown by the sender when a write succeeded but touched no row. */
export class NoRowWrittenError extends Error {
  constructor() {
    super('no_row')
    this.name = 'NoRowWrittenError'
  }
}

function field(error: unknown, name: string): unknown {
  return typeof error === 'object' && error !== null && name in error
    ? (error as Record<string, unknown>)[name]
    : undefined
}

/**
 * Classifies a failed write: a PostgREST error with the response status
 * (`{ status, code }`), a NoRowWrittenError, or anything thrown.
 */
export function classifyWriteError(error: unknown): WriteErrorClass {
  if (error instanceof NoRowWrittenError) {
    return { retry: false, reason: 'no_row' }
  }
  const status = field(error, 'status')
  const code = field(error, 'code')
  if (typeof status !== 'number' || status === 0) {
    return { retry: true, reason: 'network' }
  }
  if (status >= 500 || status === 408 || status === 429) {
    return { retry: true, reason: 'server' }
  }
  if (status === 401) return { retry: true, reason: 'auth' }
  if (code === '42501') return { retry: false, reason: 'rls' }
  if (typeof code === 'string' && code.startsWith('23')) {
    return { retry: false, reason: 'constraint' }
  }
  if (status >= 400) return { retry: false, reason: 'rejected' }
  // A non-error status reported as an error: treat it like the network.
  return { retry: true, reason: 'network' }
}
