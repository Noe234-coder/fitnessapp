import { QueryClientProvider } from '@tanstack/react-query'
import { I18nextProvider } from 'react-i18next'
import { RouterProvider } from 'react-router/dom'

import { AuthProvider } from '@/features/auth/auth-provider'
import { PersistedQueries } from '@/features/sync/persisted-queries'
import { outbox, startSync } from '@/features/sync/sync'
import { registerTrainingCacheSync } from '@/features/training/training-cache-sync'
import i18n from '@/lib/i18n'
import { queryClient } from '@/lib/query-client'

import { router } from './router'
import { UpdateBanner } from './update-banner'

// The athlete's queries are persisted to IndexedDB and his writes go through
// the Dexie outbox (features/sync). Started when this module loads, like the
// auth store.
registerTrainingCacheSync(outbox, queryClient)
startSync()

/**
 * Every app-wide provider, in one place: i18n, server data, auth, the
 * persisted athlete cache, router. The update banner sits outside the router
 * so it shows on every screen.
 */
export function AppProviders() {
  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <PersistedQueries>
            <RouterProvider router={router} />
          </PersistedQueries>
        </AuthProvider>
        <UpdateBanner />
      </QueryClientProvider>
    </I18nextProvider>
  )
}
