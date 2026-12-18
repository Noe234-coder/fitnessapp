import type { CacheUpdates } from '@/lib/offline/cache-updates'

/**
 * Placeholder until step 9: how a sent daily metrics row updates the daily
 * screen's cached queries (see trainingCacheUpdates and applySentRow).
 * Already registered in src/app/providers.tsx; step 9 replaces this file.
 */
export const dailyCacheUpdates: CacheUpdates = {
  tables: ['daily_metrics'],
}
