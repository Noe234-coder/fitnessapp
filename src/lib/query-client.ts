import { QueryClient } from '@tanstack/react-query'

import {
  ATHLETE_QUERY_PREFIX,
  PERSIST_MAX_AGE_MS,
} from '@/lib/offline/query-persistence'

/** The app's one QueryClient. */
export const queryClient = new QueryClient()

// The athlete's queries (persisted to IndexedDB, spec "Offline core") show
// cached data at once and are kept as long as the persisted cache: with the
// default 5 minutes, a restored query nobody looked at would be dropped and
// the next save would persist the cache without it.
queryClient.setQueryDefaults([ATHLETE_QUERY_PREFIX], {
  networkMode: 'offlineFirst',
  gcTime: PERSIST_MAX_AGE_MS,
})
