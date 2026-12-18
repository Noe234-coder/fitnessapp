import type { CacheUpdates } from '@/lib/offline/cache-updates'

/**
 * Placeholder until step 9: how a sent meal log updates the meals screen's
 * cached queries (see trainingCacheUpdates and applySentRow). Already
 * registered in src/app/providers.tsx; step 9 replaces this file.
 */
export const mealsCacheUpdates: CacheUpdates = {
  tables: ['meal_logs'],
}
