import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router'

import { cn } from '@/lib/utils'

import { useCheckinTabQueries } from './use-checkin'

const TABS = [
  { to: '/checkin', label: 'checkin.tabs.checkin' },
  { to: '/checkin/measurements', label: 'checkin.tabs.measurements' },
] as const

/**
 * The two-way switch at the top of the Check-in tab: Check-in · Medidas.
 * It also loads both screens' data, so either works offline later.
 */
export function CheckinTabs() {
  const { t } = useTranslation()
  useCheckinTabQueries()
  return (
    <nav
      aria-label={t('checkin.tabs.label')}
      className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
    >
      {TABS.map(({ to, label }) => (
        <NavLink
          key={to}
          to={to}
          end
          className={({ isActive }) =>
            cn(
              'flex h-10 items-center justify-center rounded-md text-sm font-medium',
              isActive
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )
          }
        >
          {t(label)}
        </NavLink>
      ))}
    </nav>
  )
}
