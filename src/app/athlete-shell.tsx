import { useTranslation } from 'react-i18next'
import { NavLink, Outlet, useMatch } from 'react-router'

import { useAuth } from '@/features/auth/auth-context'
import { SyncErrors, SyncIndicator } from '@/features/sync/sync-status'
import { useDayName } from '@/features/training/use-training'
import { cn } from '@/lib/utils'

import { athleteNavItems } from './athlete-nav'

/**
 * The layout of every athlete screen (wave 2 shared design): the sync line
 * and the changes that could not be sent, so a failed write shows on every
 * tab; the page; and the bottom bar. The page gets bottom padding the
 * height of the bar (4rem of links plus its 1px top border), so nothing is
 * hidden behind it (RootLayout adds the
 * safe area). During a workout the bar gives its place to the rest timer
 * (session-page.tsx), which has the same height.
 */
export function AthleteShell() {
  const dayName = useDayName()
  const inWorkout = useMatch('/training/:trainingDayId/week/:week') !== null
  return (
    <>
      <div className="flex flex-1 flex-col pb-[calc(4rem+1px)]">
        <div className="space-y-3 pt-4">
          <SyncIndicator />
          <SyncErrors dayName={dayName} />
        </div>
        <Outlet />
      </div>
      {inWorkout ? null : <AthleteNav />}
    </>
  )
}

function AthleteNav() {
  const { t } = useTranslation()
  const { role } = useAuth()
  const items = athleteNavItems(role === 'trainer')
  return (
    <nav
      aria-label={t('nav.label')}
      className="fixed inset-x-0 bottom-0 z-20 border-t bg-card pb-[env(safe-area-inset-bottom)]"
    >
      <ul
        className={cn(
          'mx-auto grid max-w-md',
          items.length === 5 ? 'grid-cols-5' : 'grid-cols-4',
        )}
      >
        {items.map(({ to, labelKey, icon: Icon, end }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex h-16 flex-col items-center justify-center gap-1 px-1 text-xs font-medium',
                  isActive
                    ? 'text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cn(
                      'flex h-7 w-12 items-center justify-center rounded-full',
                      isActive && 'bg-primary text-primary-foreground',
                    )}
                  >
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <span className="max-w-full truncate">{t(labelKey)}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
