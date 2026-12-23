import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { useIsRestoring } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'

import { Button } from '@/components/ui/button'
import { FormError } from '@/features/auth/form-fields'
import { parseDateParam } from '@/features/meals/date-param'
import { useToday } from '@/features/meals/use-today'
import { outbox } from '@/features/sync/sync'
import { queryView } from '@/features/training/query-view'
import { addDays, toLocalDate } from '@/features/training/weeks'

import { DayCard } from './day-card'
import { metricsChange } from './daily-writes'
import { SummaryCard } from './summary-card'
import { useDailyMetrics } from './use-daily'
import { WeekList } from './week-list'
import { mondayOfDate, weeklySummary } from './weekly-summary'

/**
 * The athlete's daily tracking (spec "Diario"): the day in the URL (today
 * by default) in a card with its four values, the seven days of its week,
 * and the week's averages. Everything is read from the cache with his
 * pending changes on top, and every change goes through the outbox, so it
 * works offline.
 */
export function DailyPage() {
  const { t, i18n } = useTranslation()
  const [params, setParams] = useSearchParams()
  const today = useToday()
  // Only while the saved cache is read back from the phone (a moment).
  const restoring = useIsRestoring()
  const date = parseDateParam(params.get('on')) ?? today
  const monday = mondayOfDate(date)
  const todayMonday = mondayOfDate(today)
  const { userId, query, rows } = useDailyMetrics()
  const view = queryView(query)
  const row = rows.find((candidate) => candidate.recorded_on === date) ?? null

  const goTo = (next: string) =>
    setParams(next === today ? {} : { on: next }, { replace: true })
  // Another week opens on the same weekday, or today in this week.
  const goToWeek = (weeks: number) => {
    const next = addDays(date, weeks * 7)
    goTo(next > today ? today : next)
  }

  const format = (value: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(i18n.language, options).format(toLocalDate(value))

  return (
    <main className="flex flex-1 flex-col gap-5 py-6">
      <h1 className="text-3xl font-semibold tracking-tight">
        {t('daily.title')}
      </h1>

      {view === 'error' ? (
        <div className="space-y-3">
          <FormError>{t('daily.loadError')}</FormError>
          <Button
            variant="outline"
            size="lg"
            className="h-11 w-full text-base"
            onClick={() => void query.refetch()}
          >
            {t('sync.retry')}
          </Button>
        </div>
      ) : null}
      {view === 'offline' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t('daily.offlineNoData')}
        </p>
      ) : null}

      <DayCard
        // A new card per date: a field's last save goes to its own day.
        key={date}
        title={
          date === today
            ? t('daily.todayTitle', {
                date: format(date, { day: 'numeric', month: 'long' }),
              })
            : format(date, { weekday: 'long', day: 'numeric', month: 'long' })
        }
        row={row}
        readOnly={date > today}
        disabled={restoring}
        onSave={(fields) =>
          void outbox.enqueue(metricsChange({ userId, date, fields }))
        }
      />

      <div className="flex items-center justify-between gap-2 rounded-lg border bg-card p-1">
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t('daily.previousWeek')}
          onClick={() => goToWeek(-1)}
        >
          <ChevronLeftIcon className="size-5" aria-hidden />
        </Button>
        <p className="min-w-0 text-center font-semibold" aria-live="polite">
          {t('daily.weekOf', {
            date: format(monday, { day: 'numeric', month: 'short' }),
          })}
        </p>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t('daily.nextWeek')}
          disabled={monday >= todayMonday}
          onClick={() => goToWeek(1)}
        >
          <ChevronRightIcon className="size-5" aria-hidden />
        </Button>
      </div>
      {monday !== todayMonday ? (
        <Button
          variant="link"
          className="-mt-3 h-11 self-center text-base"
          onClick={() => goTo(today)}
        >
          {t('daily.thisWeek')}
        </Button>
      ) : null}

      <WeekList
        monday={monday}
        rows={rows}
        selected={date}
        today={today}
        onSelect={goTo}
      />

      <SummaryCard summary={weeklySummary(rows, monday)} />
    </main>
  )
}
