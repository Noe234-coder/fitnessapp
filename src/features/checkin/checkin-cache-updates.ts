import type { CacheUpdates } from '@/lib/offline/cache-updates'

/**
 * Placeholder until step 10: how a sent check-in or measurements row
 * updates the cached queries (see trainingCacheUpdates and applySentRow).
 * Already registered in src/app/providers.tsx; step 10 replaces this file.
 */
export const checkinCacheUpdates: CacheUpdates = {
  tables: ['weekly_checkins', 'body_measurements'],
}
