import { ChevronRightIcon, UserPlusIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { TrainerPage } from '@/components/trainer-page'
import { Button } from '@/components/ui/button'
import { FormError } from '@/features/auth/form-fields'

import { useAthletes } from './athletes-api'
import { useAthleteLabel } from './athlete-label'

/** The trainer's active athletes (`/trainer/athletes`). */
export function AthletesPage() {
  const { t } = useTranslation()
  const athletes = useAthletes()
  const label = useAthleteLabel()

  return (
    <TrainerPage title={t('athletes.title')} backTo="/">
      {athletes.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t('auth.loading')}
        </p>
      ) : athletes.isError ? (
        <div className="space-y-3">
          <FormError>{t('athletes.loadError')}</FormError>
          <Button
            variant="outline"
            size="lg"
            className="h-11 w-full text-base"
            onClick={() => void athletes.refetch()}
          >
            {t('athletes.retry')}
          </Button>
        </div>
      ) : athletes.data.length === 0 ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{t('athletes.empty')}</p>
          <InviteLink />
        </div>
      ) : (
        <div className="space-y-4">
          <ul className="divide-y rounded-lg border">
            {athletes.data.map((athlete) => (
              <li key={athlete.id}>
                <Link
                  to={`/trainer/athletes/${athlete.id}`}
                  className="flex min-h-14 items-center justify-between gap-3 rounded-lg px-4 py-2 font-medium outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="break-words">{label(athlete)}</span>
                  <ChevronRightIcon
                    className="size-5 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>
          <InviteLink />
        </div>
      )}
    </TrainerPage>
  )
}

function InviteLink() {
  const { t } = useTranslation()
  return (
    <Button
      asChild
      variant="outline"
      size="lg"
      className="h-11 w-full text-base"
    >
      <Link to="/trainer/invites">
        <UserPlusIcon aria-hidden />
        {t('athletes.invite')}
      </Link>
    </Button>
  )
}
