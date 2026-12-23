import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { FormError } from '@/features/auth/form-fields'
import { formatSigned } from '@/features/nutrition/format'
import { formatDecimal } from '@/features/training/set-input'

import { CorrectionField } from './correction-field'
import { parseCentimetres, parseHeight } from './inputs'
import { MEASUREMENT_SITES, withChanges } from './measurement-changes'
import { reviewErrorKey } from './review-errors'
import {
  correct,
  saveAthleteProfile,
  useMeasurements,
  useReviewMutation,
  type AthleteProfile,
} from './review-api'
import { useShortDate } from './use-review-week'
import { QueryState } from './week-nav'

/**
 * Medidas (spec "Medidas"): the athlete's sex, height and goals (his
 * athlete_profiles row, which the body fat needs), then every measurement
 * with the change vs the previous one and the body fat %. Values of
 * existing rows can be corrected in place.
 */
export function MeasurementsTab({ athleteId }: { athleteId: string }) {
  const { t, i18n } = useTranslation()
  const shortDate = useShortDate()
  const data = useMeasurements(athleteId)
  const save = useReviewMutation(correct)

  if (data.isPending || data.isError) {
    return (
      <QueryState
        pending={data.isPending}
        error={data.isError}
        onRetry={() => void data.refetch()}
      />
    )
  }

  const number = (value: number | null) => formatDecimal(value, i18n.language)
  const rows = withChanges(data.data.measurements)

  return (
    <div className="space-y-6">
      <ProfileForm athleteId={athleteId} profile={data.data.profile} />

      <section className="space-y-2">
        <h3 className="text-lg font-semibold">
          {t('review.measurements.tableTitle')}
        </h3>
        {rows.length === 0 ? (
          <p className="text-muted-foreground">
            {t('review.measurements.empty')}
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {t('review.measurements.hint')}
            </p>
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="text-sm">
                <thead className="bg-muted/50 text-left text-muted-foreground">
                  <tr>
                    <th className="sticky left-0 bg-muted px-2 py-2 font-medium">
                      {t('review.measurements.date')}
                    </th>
                    <th className="px-2 py-2 font-medium whitespace-nowrap">
                      {t('review.measurements.bodyFat')}
                    </th>
                    {MEASUREMENT_SITES.map((site) => (
                      <th
                        key={site}
                        className="px-2 py-2 font-medium whitespace-nowrap"
                      >
                        {t(`review.measurements.sites.${site}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map(({ row, changes }) => {
                    const fat = data.data.bodyFat.get(row.id) ?? null
                    return (
                      <tr key={row.id}>
                        <th
                          scope="row"
                          className="sticky left-0 bg-card px-2 py-1 text-left font-medium whitespace-nowrap"
                        >
                          {shortDate(row.measured_on)}
                        </th>
                        <td className="px-2 py-1 font-medium">
                          {fat === null ? '—' : `${number(fat)} %`}
                        </td>
                        {MEASUREMENT_SITES.map((site) => (
                          <td key={site} className="min-w-20 px-1 py-1">
                            <CorrectionField
                              value={row[site]}
                              parse={parseCentimetres}
                              format={number}
                              inputMode="decimal"
                              label={`${shortDate(row.measured_on)} · ${t(`review.measurements.sites.${site}`)}`}
                              onSave={(value) =>
                                save.mutateAsync({
                                  table: 'body_measurements',
                                  id: row.id,
                                  fields: { [site]: value },
                                })
                              }
                            />
                            {changes[site] !== null ? (
                              <span className="block px-1.5 text-xs text-muted-foreground">
                                {formatSigned(changes[site], i18n.language)}
                              </span>
                            ) : null}
                          </td>
                        ))}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  )
}

function ProfileForm({
  athleteId,
  profile,
}: {
  athleteId: string
  profile: AthleteProfile | null
}) {
  const { t, i18n } = useTranslation()
  const save = useReviewMutation(saveAthleteProfile)
  const [sex, setSex] = useState(profile?.sex ?? '')
  const [height, setHeight] = useState(
    formatDecimal(profile?.height_cm ?? null, i18n.language),
  )
  const [longGoal, setLongGoal] = useState(profile?.long_term_goal ?? '')
  const [shortGoal, setShortGoal] = useState(profile?.short_term_goal ?? '')
  const [heightInvalid, setHeightInvalid] = useState(false)
  const [saved, setSaved] = useState(false)

  function submit(event: FormEvent) {
    event.preventDefault()
    setSaved(false)
    const parsed = parseHeight(height)
    if (!parsed.ok) {
      setHeightInvalid(true)
      return
    }
    setHeightInvalid(false)
    save.mutate(
      {
        athleteId,
        profile: {
          sex: sex === '' ? null : sex,
          height_cm: parsed.value,
          long_term_goal: longGoal.trim() === '' ? null : longGoal.trim(),
          short_term_goal: shortGoal.trim() === '' ? null : shortGoal.trim(),
        },
      },
      { onSuccess: () => setSaved(true) },
    )
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-lg border bg-card px-4 py-3"
      noValidate
    >
      <h3 className="text-lg font-semibold">
        {t('review.measurements.profileTitle')}
      </h3>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="athlete-sex">{t('review.measurements.sex')}</Label>
          <select
            id="athlete-sex"
            value={sex}
            onChange={(event) => setSex(event.target.value)}
            className="h-11 w-full rounded-lg border border-input bg-field px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <option value="">{t('review.measurements.sexUnset')}</option>
            <option value="male">{t('review.measurements.male')}</option>
            <option value="female">{t('review.measurements.female')}</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="athlete-height">
            {t('review.measurements.height')}
          </Label>
          <Input
            id="athlete-height"
            inputMode="decimal"
            autoComplete="off"
            value={height}
            aria-invalid={heightInvalid || undefined}
            onChange={(event) => setHeight(event.target.value)}
            className="h-11 text-base"
          />
        </div>
      </div>
      {heightInvalid ? (
        <FormError>{t('review.measurements.invalidHeight')}</FormError>
      ) : null}
      <p className="text-sm text-muted-foreground">
        {t('review.measurements.bodyFatHint')}
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="athlete-long-goal">
          {t('review.measurements.longGoal')}
        </Label>
        <Textarea
          id="athlete-long-goal"
          value={longGoal}
          onChange={(event) => setLongGoal(event.target.value)}
          className="text-base"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="athlete-short-goal">
          {t('review.measurements.shortGoal')}
        </Label>
        <Textarea
          id="athlete-short-goal"
          value={shortGoal}
          onChange={(event) => setShortGoal(event.target.value)}
          className="text-base"
        />
      </div>
      {save.isError ? (
        <FormError>
          {t('review.measurements.saveError', {
            reason: t(reviewErrorKey(save.error)),
          })}
        </FormError>
      ) : null}
      {saved && !save.isPending ? (
        <p role="status" className="text-sm">
          {t('review.measurements.saved')}
        </p>
      ) : null}
      <Button
        type="submit"
        size="lg"
        className="h-11 w-full text-base"
        disabled={save.isPending}
      >
        {t(
          save.isPending
            ? 'review.measurements.saving'
            : 'review.measurements.save',
        )}
      </Button>
    </form>
  )
}
