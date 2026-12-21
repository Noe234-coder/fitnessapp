import { useTranslation } from 'react-i18next'

import {
  formatGrams,
  formatKcal,
  formatSigned,
} from '@/features/nutrition/format'
import { diffMacros, kcal, type Macros } from '@/features/nutrition/macros'
import { toLocalDate } from '@/features/training/weeks'

import type { DayType } from './day-type'
import type { DayTarget } from './meal-day'

/**
 * The day's summary (spec "Day totals"): what the ticked meals add up to,
 * against the day's target (the saved one on that date, or the plan's own
 * totals), and the difference. kcal = 4/4/9, rounded for display only.
 */
export function DayTotalsCard({
  eaten,
  target,
  dayType,
}: {
  eaten: Macros
  target: DayTarget | null
  dayType: DayType
}) {
  const { t, i18n } = useTranslation()
  const g = (value: number) => formatGrams(value, i18n.language)
  const diff = target ? diffMacros(eaten, target.macros) : null
  const rows: {
    key: string
    label: string
    eaten: string
    target: string | null
    diff: string | null
  }[] = (['protein', 'carbs', 'fat'] as const).map((macro) => ({
    key: macro,
    label: t(`meals.totals.${macro}`),
    eaten: g(eaten[macro]),
    target: target ? g(target.macros[macro]) : null,
    diff: diff ? formatSigned(diff[macro], i18n.language) : null,
  }))
  rows.push({
    key: 'kcal',
    label: t('meals.totals.kcal'),
    eaten: formatKcal(kcal(eaten), i18n.language),
    target: target ? formatKcal(kcal(target.macros), i18n.language) : null,
    diff: diff ? formatSigned(kcal(diff), i18n.language, 0) : null,
  })
  const dayTypeLabel =
    dayType === 'training'
      ? t('meals.totals.dayTypeTraining')
      : t('meals.totals.dayTypeRest')
  const date = (value: string) =>
    new Intl.DateTimeFormat(i18n.language, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(toLocalDate(value))

  return (
    <section
      aria-labelledby="day-totals-title"
      className="space-y-2 rounded-xl border bg-muted/30 p-3"
    >
      <h2 id="day-totals-title" className="font-semibold">
        {t('meals.totals.title')}
      </h2>
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="text-muted-foreground">
            <th scope="col" className="py-1 text-left font-normal">
              <span className="sr-only">{t('meals.totals.title')}</span>
            </th>
            <th scope="col" className="py-1 text-right font-normal">
              {t('meals.totals.eaten')}
            </th>
            {target ? (
              <>
                <th scope="col" className="py-1 text-right font-normal">
                  {t('meals.totals.target')}
                </th>
                <th scope="col" className="py-1 text-right font-normal">
                  {t('meals.totals.difference')}
                </th>
              </>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-t">
              <th scope="row" className="py-1.5 text-left font-medium">
                {row.label}
              </th>
              <td className="py-1.5 text-right">{row.eaten}</td>
              {target ? (
                <>
                  <td className="py-1.5 text-right">{row.target}</td>
                  <td className="py-1.5 text-right">{row.diff}</td>
                </>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">
        {target === null
          ? t('meals.totals.noTarget')
          : target.source === 'target' && target.effectiveOn
            ? t('meals.totals.fromTarget', {
                dayType: dayTypeLabel,
                date: date(target.effectiveOn),
              })
            : t('meals.totals.fromPlan', { dayType: dayTypeLabel })}
      </p>
    </section>
  )
}
