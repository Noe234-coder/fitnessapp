import { useTranslation } from 'react-i18next'
import { Link, Navigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/auth-context'
import { LogoutButton } from '@/features/sync/logout-button'

const trainerLinks = [
  { to: '/trainer/programs', label: 'home.programs' },
  { to: '/trainer/athletes', label: 'home.athletes' },
  { to: '/trainer/exercises', label: 'home.exercises' },
  { to: '/trainer/foods', label: 'home.foods' },
  { to: '/trainer/invites', label: 'home.inviteAthlete' },
] as const

/**
 * The trainer's home page. An athlete lands on his training instead; a
 * trainer who is his own athlete (D1) gets a "my training" button.
 */
export function HomePage() {
  const { t } = useTranslation()
  const { user, role, hasActiveLink } = useAuth()

  if (role === 'athlete') return <Navigate to="/training" replace />

  return (
    <main className="flex flex-1 flex-col justify-center gap-8 py-10">
      <div className="space-y-3">
        <p className="text-sm font-medium text-muted-foreground">
          {t('app.name')}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight break-words">
          {t('home.greeting', { name: user?.fullName ?? user?.email ?? '' })}
        </h1>
        <p className="text-lg text-muted-foreground">
          {t(role === 'trainer' ? 'home.roleTrainer' : 'home.roleAthlete')}
        </p>
      </div>
      <div className="space-y-3">
        {role === 'trainer' && hasActiveLink ? (
          <Button asChild size="lg" className="h-11 w-full text-base">
            <Link to="/training">{t('home.myTraining')}</Link>
          </Button>
        ) : null}
        {role === 'trainer' ? (
          <>
            {trainerLinks.map(({ to, label }) => (
              <Button
                key={to}
                asChild
                size="lg"
                variant={to === '/trainer/invites' ? 'secondary' : 'default'}
                className="h-11 w-full text-base"
              >
                <Link to={to}>{t(label)}</Link>
              </Button>
            ))}
          </>
        ) : null}
        <LogoutButton />
      </div>
    </main>
  )
}
