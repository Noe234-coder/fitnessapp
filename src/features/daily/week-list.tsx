import { useTranslation } from 'react-i18next'

import { formatDecimal } from '@/features/training/set-input'
import { toLocalDate } from '@/features/training/weeks'
import { cn } from '@/lib/utils'

import type { DailyRow } from './daily-cache'
import { formatSleep } from './daily-input'
import { weekDates } from './weekly-summary'

/**
 * The seven days of the shown week (spec "The week"), with their four
 * values. Tapping a day opens it in the card above; future days can't be
 * opened.
 */
export function WeekList({
  monday,
  rows,
  selected,
  today,
  onSelect,
}: {
  monday: string
  rows: readonly DailyRow[]
  selected: string
  today: string
  onSelect: (date: string) => void
}) {
  const { t, i18n } = useTranslation()
  const empty = t('daily.week.empty')
  const show = (value: string | null) => value ?? empty
  const dayLabel = (date: string) =>
    new Intl.DateTimeFormat(i18n.language, {
      weekday: 'short',
      day: 'numeric',
    }).format(toLocalDate(date))
  const fullDate = (date: string) =>
    new Intl.DateTimeFormat(i18n.language, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(toLocalDate(date))
  const columns =
    'grid grid-cols-[minmax(3.5rem,1fr)_1fr_1fr_1fr_minmax(2.5rem,0.6fr)] items-center gap-1 px-2'

  return (
    <section aria-labelledby="week-list-title" className="space-y-2">
      <h2 id="week-list-title" className="text-lg font-semibold">
        {t('daily.week.title')}
      </h2>
      <div aria-hidden className={cn(columns, 'text-xs text-muted-foreground')}>
        <span>{t('daily.week.day')}</span>
        <span className="text-right">{t('daily.week.weight')}</span>
        <span className="text-right">{t('daily.week.steps')}</span>
        <span className="text-right">{t('daily.week.sleep')}</span>
        <span className="text-right">{t('daily.week.stress')}</span>
      </div>
      <ul className="space-y-1">
        {weekDates(monday).map((date) => {
          const row = rows.find((candidate) => candidate.recorded_on === date)
          const values = [
            row?.fasted_weight_kg != null
              ? formatDecimal(row.fasted_weight_kg, i18n.language)
              : null,
            row?.steps != null ? String(row.steps) : null,
            row?.sleep_minutes != null ? formatSleep(row.sleep_minutes) : null,
            row?.stress != null ? String(row.stress) : null,
          ]
          return (
            <li key={date}>
              <button
                type="button"
                aria-current={date === selected ? 'date' : undefined}
                aria-label={t('daily.week.open', {
                  date: fullDate(date),
                  weight: values[0] ?? t('daily.week.noValue'),
                  steps: values[1] ?? t('daily.week.noValue'),
                  sleep: values[2] ?? t('daily.week.noValue'),
                  stress: values[3] ?? t('daily.week.noValue'),
                })}
                disabled={date > today}
                className={cn(
                  columns,
                  'min-h-11 w-full rounded-lg border text-sm tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50',
                  date === selected
                    ? 'border-highlight-foreground bg-highlight'
                    : 'bg-card hover:bg-muted',
                )}
                onClick={() => onSelect(date)}
              >
                <span className="text-left font-medium first-letter:uppercase">
                  {dayLabel(date)}
                </span>
                {values.map((value, index) => (
                  <span key={index} className="truncate text-right">
                    {show(value)}
                  </span>
                ))}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
