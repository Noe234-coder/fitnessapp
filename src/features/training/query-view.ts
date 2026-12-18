import type { FetchStatus } from '@tanstack/react-query'

/**
 * What an athlete screen shows for a query (spec "Offline core"): its data
 * whenever there is some; with none, the "no connection" screen while the
 * fetch waits for a connection (fetchStatus 'paused', instead of loading
 * forever), the error after it failed, and the loading line otherwise.
 */
export type QueryView = 'ready' | 'loading' | 'offline' | 'error'

export function queryView(query: {
  data: unknown
  fetchStatus: FetchStatus
  isError: boolean
}): QueryView {
  if (query.data !== undefined) return 'ready'
  if (query.isError) return 'error'
  if (query.fetchStatus === 'paused') return 'offline'
  return 'loading'
}
