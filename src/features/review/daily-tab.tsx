import { useTranslation } from 'react-i18next'

import { formatSigned } from '@/features/nutrition/format'
import { formatDecimal } from '@/features/training/set-input'

import { CorrectionField } from './correction-field'
import {
  formatSleep,
  parseBodyWeight,
  parseSleep,
  parseSteps,
  parseStress,
} from './inputs'
import {
  correct,
  useDailyWeek,
  useReviewMutation,
  type Correction,
  type DailyRow,
  type WeeklyRow,
} from './review-api'
import { useReviewWeek, useShortDate } from './use-review-week'
import { rowsByDate } from './week-rows'
import { QueryState, WeekNav } from './week-nav'

type DailyFields = Extract<Correction, { table: 'daily_metrics' }>['fields']

/**
 * Diario (spec "Diario"): the shown week's daily metrics, Monday to Sunday,
 * values of existing rows correctable in place; the week's averages and
 * weight change (daily_metrics_weekly), and the 8 weeks up to it.
 */
export function DailyTab({ athleteId }: { athleteId: string }) {
  const { t, i18n } = useTranslation()
  const { monday } = useReviewWeek()
  const shortDate = useShortDate()
  const week = useDailyWeek(athleteId, monday)
  const save = useReviewMutation(correct)
  const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: 'short' })

  const number = (value: number | null) => formatDecimal(value, i18n.language)
  const integer = (value: number | null) =>
    value === null ? '' : String(value)

  let content
  if (week.isPending || week.isError) {
    content = (
      <QueryState
        pending={week.isPending}
        error={week.isError}
        onRetry={() => void week.refetch()}
      />
    )
  } else {
    const days = rowsByDate(monday, week.data.days, (row) => row.recorded_on)
    const summary =
      week.data.weeks.find((row) => row.week_starts_on === monday) ?? null
    const onSave = (row: DailyRow) => (fields: DailyFields) =>
      save.mutateAsync({ table: 'daily_metrics', id: row.id, fields })
    content = (
      <div className="space-y-5">
        <p className="text-sm text-muted-foreground">
          {t('review.daily.hint')}
        </p>
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[26rem] text-sm">
            <thead className="bg-muted/50 text-left text-muted-foreground">
              <tr>
                <th className="px-2 py-2 font-medium">
                  {t('review.daily.day')}
                </th>
                <th className="px-2 py-2 font-medium">
                  {t('review.daily.weight')}
                </th>
                <th className="px-2 py-2 font-medium">
                  {t('review.daily.steps')}
                </th>
                <th className="px-2 py-2 font-medium">
                  {t('review.daily.sleep')}
                </th>
                <th className="px-2 py-2 font-medium">
                  {t('review.daily.stress')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {days.map(({ date, row }) => (
                <tr key={date}>
                  <th
                    scope="row"
                    className="px-2 py-1 text-left font-medium whitespace-nowrap"
                  >
                    {weekday.format(new Date(`${date}T12:00:00`))}{' '}
                    <span className="font-normal text-muted-foreground">
                      {shortDate(date)}
                    </span>
                  </th>
                  {row ? (
                    <>
                      <td className="min-w-20 px-1 py-1">
                        <CorrectionField
                          key={`${row.id}-w`}
                          value={row.fasted_weight_kg}
                          parse={parseBodyWeight}
                          format={number}
                          inputMode="decimal"
                          label={`${shortDate(date)} · ${t('review.daily.weight')}`}
                          onSave={(fasted_weight_kg) =>
                            onSave(row)({ fasted_weight_kg })
                          }
                        />
                      </td>
                      <td className="min-w-20 px-1 py-1">
                        <CorrectionField
                          key={`${row.id}-s`}
                          value={row.steps}
                          parse={parseSteps}
                          format={integer}
                          inputMode="numeric"
                          label={`${shortDate(date)} · ${t('review.daily.steps')}`}
                          onSave={(steps) => onSave(row)({ steps })}
                        />
                      </td>
                      <td className="min-w-20 px-1 py-1">
                        <CorrectionField
                          key={`${row.id}-sl`}
                          value={row.sleep_minutes}
                          parse={parseSleep}
                          format={formatSleep}
                          label={`${shortDate(date)} · ${t('review.daily.sleep')}`}
                          onSave={(sleep_minutes) =>
                            onSave(row)({ sleep_minutes })
                          }
                        />
                      </td>
                      <td className="min-w-20 px-1 py-1">
                        <CorrectionField
                          key={`${row.id}-st`}
                          value={row.stress}
                          parse={parseStress}
                          format={integer}
                          inputMode="numeric"
                          label={`${shortDate(date)} · ${t('review.daily.stress')}`}
                          onSave={(stress) => onSave(row)({ stress })}
                        />
                      </td>
                    </>
                  ) : (
                    <td colSpan={4} className="px-2 py-2 text-muted-foreground">
                      {t('review.daily.noRow')}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <WeekSummary summary={summary} />
        <History weeks={week.data.weeks} />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <WeekNav />
      {content}
    </div>
  )
}

function useWeeklyFormat() {
  const { i18n } = useTranslation()
  return {
    // The unit goes with a value only: a week without weight shows "—".
    weight: (value: number | null) =>
      value === null ? '—' : `${formatDecimal(value, i18n.language)} kg`,
    change: (value: number | null) =>
      value === null ? '—' : `${formatSigned(value, i18n.language, 2)} kg`,
  }
}

function WeekSummary({ summary }: { summary: WeeklyRow | null }) {
  const { t, i18n } = useTranslation()
  const format = useWeeklyFormat()
  if (summary === null) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('review.daily.noSummary')}
      </p>
    )
  }
  const items = [
    [t('review.daily.avgWeight'), format.weight(summary.avg_weight_kg)],
    [t('review.daily.weightChange'), format.change(summary.weight_change_kg)],
    [
      t('review.daily.avgSteps'),
      summary.avg_steps === null
        ? '—'
        : formatDecimal(summary.avg_steps, i18n.language),
    ],
    [
      t('review.daily.avgSleep'),
      summary.avg_sleep_minutes === null
        ? '—'
        : formatSleep(summary.avg_sleep_minutes),
    ],
    [
      t('review.daily.avgStress'),
      summary.avg_stress === null
        ? '—'
        : formatDecimal(summary.avg_stress, i18n.language),
    ],
    [t('review.daily.weightDays'), String(summary.weight_days ?? 0)],
  ] as const
  return (
    <section className="space-y-2 rounded-lg border bg-card px-4 py-3">
      <h3 className="font-semibold">{t('review.daily.summaryTitle')}</h3>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {items.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium whitespace-nowrap">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function History({ weeks }: { weeks: WeeklyRow[] }) {
  const { t } = useTranslation()
  const shortDate = useShortDate()
  const format = useWeeklyFormat()
  if (weeks.length === 0) return null
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{t('review.daily.historyTitle')}</h3>
      <ul className="divide-y rounded-lg border bg-card text-sm">
        {weeks.map((row) => (
          <li
            key={row.week_starts_on}
            className="flex justify-between gap-3 px-4 py-2"
          >
            <span className="text-muted-foreground">
              {row.week_starts_on ? shortDate(row.week_starts_on) : ''}
            </span>
            <span>
              {t('review.daily.historyRow', {
                weight: format.weight(row.avg_weight_kg),
                change: format.change(row.weight_change_kg),
              })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
