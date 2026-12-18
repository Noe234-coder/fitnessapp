import { QueryClient } from '@tanstack/react-query'

import { ATHLETE_QUERY_PREFIX } from '@/lib/offline/query-persistence'

/** The app's one QueryClient. */
export const queryClient = new QueryClient()

// The athlete's queries (persisted to IndexedDB, spec "Offline core") show
// cached data at once and stay in memory while the app runs: with the
// default 5 minutes, a restored query nobody looked at would be dropped and
// the next save would persist the cache without it. Infinity, not 30 days:
// a timer longer than 2^31 - 1 ms (24.8 days) fires at once, which would
// drop every unobserved query immediately. The 30 days are enforced on the
// persisted cache (maxAge).
queryClient.setQueryDefaults([ATHLETE_QUERY_PREFIX], {
  networkMode: 'offlineFirst',
  gcTime: Infinity,
})
