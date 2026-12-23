import { ChevronRightIcon, UserPlusIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { TrainerPage } from '@/components/trainer-page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FormError } from '@/features/auth/form-fields'
import { orderForReview } from '@/features/review/athlete-order'
import { badgesByAthlete, type Badges } from '@/features/review/checkin-status'
import { daysBetween, lastActivityOn } from '@/features/review/last-activity'
import { useListSummary } from '@/features/review/review-api'
import { localDateString, mondayOf } from '@/features/training/weeks'

import { useAthletes } from './athletes-api'
import { useAthleteLabel } from './athlete-label'

/**
 * The trainer's active athletes (`/trainer/athletes`): himself first, then
 * those with a new or updated check-in, then by name; each with his check-in
 * badges and last activity (step 11).
 */
export function AthletesPage() {
  const { t } = useTranslation()
  const athletes = useAthletes()
  const label = useAthleteLabel()
  const now = new Date()
  const todayMonday = mondayOf(now)
  const today = localDateString(now)
  const summary = useListSummary(
    athletes.data?.map((athlete) => athlete.id) ?? [],
    todayMonday,
  )
  const badges = summary.data
    ? badgesByAthlete(summary.data.checkins, summary.data.reviews, todayMonday)
    : new Map<string, Badges>()
  const ordered = orderForReview(athletes.data ?? [], new Set(badges.keys()))

  function activityLabel(athleteId: string): string | null {
    if (!summary.data) return null
    const date = lastActivityOn(summary.data.activity.get(athleteId) ?? null)
    if (date === null) return t('review.list.noActivity')
    const days = Math.max(0, daysBetween(date, today))
    if (days === 0) return t('review.list.activityToday')
    if (days === 1) return t('review.list.activityYesterday')
    return t('review.list.activityDaysAgo', { count: days })
  }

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
          {summary.isError ? (
            <FormError>{t('review.list.summaryError')}</FormError>
          ) : null}
          <ul className="divide-y rounded-lg border bg-card">
            {ordered.map((athlete) => (
              <li key={athlete.id}>
                <Link
                  to={`/trainer/athletes/${athlete.id}`}
                  className="flex min-h-14 items-center justify-between gap-3 rounded-lg px-4 py-2 font-medium outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="min-w-0 space-y-1">
                    <span className="block break-words">{label(athlete)}</span>
                    <CheckinBadges badges={badges.get(athlete.id) ?? null} />
                    {activityLabel(athlete.id) ? (
                      <span className="block text-sm font-normal text-muted-foreground">
                        {activityLabel(athlete.id)}
                      </span>
                    ) : null}
                  </span>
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

function CheckinBadges({ badges }: { badges: Badges | null }) {
  const { t } = useTranslation()
  if (badges === null) return null
  const text = (label: string, count: number) =>
    count > 1 ? t('review.list.withCount', { label, count }) : label
  return (
    <span className="flex flex-wrap gap-1.5">
      {badges.newCount > 0 ? (
        <Badge>{text(t('review.list.newCheckin'), badges.newCount)}</Badge>
      ) : null}
      {badges.updatedCount > 0 ? (
        <Badge variant="secondary">
          {text(t('review.list.updatedCheckin'), badges.updatedCount)}
        </Badge>
      ) : null}
    </span>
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
