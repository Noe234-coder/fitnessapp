import { useTranslation } from 'react-i18next'

import { formatShortDate } from '@/features/sync/context-label'
import { cn } from '@/lib/utils'

import type { AthleteProfile, MeasurementRowData } from './checkin-api'
import { bodyFatPct, profileGap } from './body-fat'
import { MEASUREMENT_SITES, withChanges } from './measurements'

const GAP_KEYS = {
  sex: 'measurements.bodyFat.missingSex',
  height: 'measurements.bodyFat.missingHeight',
  both: 'measurements.bodyFat.missingBoth',
} as const

/**
 * His measurements by date, newest first (spec "History"): each site with
 * its change vs the previous value, and the body-fat estimate computed on
 * the phone (body-fat.ts), "—" when it can't be. Tapping a date opens it in
 * the form. Scrolls sideways on a narrow screen, the date column fixed.
 */
export function MeasurementsHistory({
  rows,
  profile,
  current,
  onOpen,
}: {
  rows: readonly MeasurementRowData[]
  /** His athlete profile; undefined while it has never loaded. */
  profile: AthleteProfile | null | undefined
  current: string
  onOpen: (date: string) => void
}) {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const history = withChanges(rows)
  const number = (value: number, signed = false, digits = 1) =>
    new Intl.NumberFormat(language, {
      maximumFractionDigits: digits,
      signDisplay: signed ? 'exceptZero' : 'auto',
      useGrouping: false,
    }).format(value)
  const fat = (row: MeasurementRowData) =>
    profile ? bodyFatPct(profile, row) : null
  const gap = profile === undefined ? 'none' : profileGap(profile)
  const missingSites =
    gap === 'none' && profile && history.some((row) => fat(row) === null)

  return (
    <section className="space-y-3 border-t pt-5">
      <h2 className="text-xl font-semibold">
        {t('measurements.history.title')}
      </h2>
      {gap !== 'none' ? (
        <p className="text-sm text-muted-foreground">{t(GAP_KEYS[gap])}</p>
      ) : null}
      {history.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('measurements.history.empty')}
        </p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-max min-w-full border-collapse text-sm">
              <thead>
                <tr className="border-b bg-muted/50 text-left">
                  <th
                    scope="col"
                    className="sticky left-0 bg-muted px-3 py-2 font-medium"
                  >
                    {t('measurements.history.date')}
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    {t('measurements.history.bodyFat')}
                  </th>
                  {MEASUREMENT_SITES.map((site) => (
                    <th
                      key={site}
                      scope="col"
                      className="px-3 py-2 font-medium whitespace-nowrap"
                    >
                      {t(`measurements.short.${site}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {history.map((row) => {
                  const pct = fat(row)
                  const isCurrent = row.measured_on === current
                  return (
                    <tr
                      key={row.measured_on}
                      className="border-b last:border-b-0"
                    >
                      <th
                        scope="row"
                        className={cn(
                          'sticky left-0 bg-card p-0 text-left font-medium',
                          isCurrent && 'bg-muted',
                        )}
                      >
                        <button
                          type="button"
                          aria-current={isCurrent ? 'date' : undefined}
                          onClick={() => onOpen(row.measured_on)}
                          className="min-h-11 w-full px-3 py-2 text-left whitespace-nowrap underline-offset-4 hover:underline"
                        >
                          {formatShortDate(row.measured_on, language)}
                        </button>
                      </th>
                      <td className="px-3 py-2 tabular-nums">
                        {pct === null ? '—' : `${number(pct, false, 2)} %`}
                      </td>
                      {MEASUREMENT_SITES.map((site) => {
                        const value = row[site]
                        const change = row.changes[site]
                        return (
                          <td
                            key={site}
                            className="px-3 py-2 align-top tabular-nums"
                          >
                            {value === null ? (
                              <span className="text-muted-foreground">—</span>
                            ) : (
                              <>
                                <span className="block">{number(value)}</span>
                                {change !== null ? (
                                  <span className="block text-xs text-muted-foreground">
                                    {number(change, true)}
                                  </span>
                                ) : null}
                              </>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {missingSites ? (
            <p className="text-xs text-muted-foreground">
              {t(
                profile?.sex === 'female'
                  ? 'measurements.bodyFat.needsFemale'
                  : 'measurements.bodyFat.needsMale',
              )}
            </p>
          ) : null}
        </>
      )}
    </section>
  )
}
