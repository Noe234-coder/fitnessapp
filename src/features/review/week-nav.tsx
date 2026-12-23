import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { addDays, toLocalDate } from '@/features/training/weeks'

import { useReviewWeek } from './use-review-week'

/** Arrows around the shown week, with an optional line above the date. */
export function WeekNav({ title }: { title?: ReactNode }) {
  const { t, i18n } = useTranslation()
  const { monday, todayMonday, goTo } = useReviewWeek()
  const date = new Intl.DateTimeFormat(i18n.language, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(toLocalDate(monday))

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 rounded-lg border bg-card p-1">
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t('review.week.previous')}
          onClick={() => goTo(addDays(monday, -7))}
        >
          <ChevronLeftIcon className="size-5" aria-hidden />
        </Button>
        <div className="min-w-0 text-center" aria-live="polite">
          {title ? <p className="font-semibold break-words">{title}</p> : null}
          <p className="text-sm text-muted-foreground">
            {t('review.week.of', { date })}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t('review.week.next')}
          onClick={() => goTo(addDays(monday, 7))}
        >
          <ChevronRightIcon className="size-5" aria-hidden />
        </Button>
      </div>
      {monday !== todayMonday ? (
        <div className="text-center">
          <Button
            variant="link"
            className="h-9 text-base"
            onClick={() => goTo(todayMonday)}
          >
            {t('review.week.current')}
          </Button>
        </div>
      ) : null}
    </div>
  )
}

/** Loading, error (with retry) or nothing, for a tab's queries. */
export function QueryState({
  pending,
  error,
  onRetry,
}: {
  pending: boolean
  error: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()
  if (error) {
    return (
      <div className="space-y-3">
        <p role="alert" className="text-sm text-destructive">
          {t('review.loadError')}
        </p>
        <Button
          variant="outline"
          size="lg"
          className="h-11 w-full text-base"
          onClick={onRetry}
        >
          {t('review.retry')}
        </Button>
      </div>
    )
  }
  if (pending) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t('auth.loading')}
      </p>
    )
  }
  return null
}
