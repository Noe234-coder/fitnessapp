import { useTranslation } from 'react-i18next'

import { formatSigned } from '@/features/nutrition/format'

import { formatSleep } from './daily-input'
import type { WeeklySummary } from './weekly-summary'

/**
 * The shown week's averages (spec "Weekly summary"), computed on the phone
 * with the daily_metrics_weekly view's math (weekly-summary.ts).
 */
export function SummaryCard({ summary }: { summary: WeeklySummary }) {
  const { t, i18n } = useTranslation()
  const empty = t('daily.week.empty')
  const number = (value: number | null, digits: number) =>
    value === null
      ? empty
      : new Intl.NumberFormat(i18n.language, {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
          useGrouping: false,
        }).format(value)
  const items: { key: string; label: string; value: string; hint?: string }[] =
    [
      {
        key: 'weight',
        label: t('daily.summary.avgWeight'),
        value:
          summary.avgWeightKg === null
            ? empty
            : t('daily.summary.kg', { value: number(summary.avgWeightKg, 2) }),
      },
      {
        key: 'days',
        label: t('daily.summary.weightDays'),
        value: t('daily.summary.weightDaysValue', {
          count: summary.weightDays,
        }),
      },
      {
        key: 'change',
        label: t('daily.summary.change'),
        value:
          summary.weightChangeKg === null
            ? empty
            : t('daily.summary.kg', {
                value: formatSigned(summary.weightChangeKg, i18n.language, 2),
              }),
        hint: t('daily.summary.changeHint'),
      },
      {
        key: 'steps',
        label: t('daily.summary.avgSteps'),
        value: number(summary.avgSteps, 0),
      },
      {
        key: 'sleep',
        label: t('daily.summary.avgSleep'),
        value:
          summary.avgSleepMinutes === null
            ? empty
            : formatSleep(summary.avgSleepMinutes),
      },
      {
        key: 'stress',
        label: t('daily.summary.avgStress'),
        value: number(summary.avgStress, 1),
      },
    ]

  return (
    <section
      aria-labelledby="week-summary-title"
      className="space-y-3 rounded-xl border bg-muted/30 p-4"
    >
      <h2 id="week-summary-title" className="text-lg font-semibold">
        {t('daily.summary.title')}
      </h2>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        {items.map((item) => (
          <div key={item.key} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{item.label}</dt>
            <dd className="text-base font-medium tabular-nums">{item.value}</dd>
            {item.hint ? (
              <dd className="text-xs text-muted-foreground">{item.hint}</dd>
            ) : null}
          </div>
        ))}
      </dl>
    </section>
  )
}
