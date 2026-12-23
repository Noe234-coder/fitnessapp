import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { FormError } from '@/features/auth/form-fields'
import { formatShortDate } from '@/features/sync/context-label'
import { outbox } from '@/features/sync/sync'
import { useOutboxEntries } from '@/features/sync/use-outbox'
import { queryView } from '@/features/training/query-view'
import { useUserId } from '@/features/training/use-training'
import { localDateString } from '@/features/training/weeks'
import { rowKey } from '@/lib/offline/outbox-rules'
import { cn } from '@/lib/utils'

import type { MeasurementRowData } from './checkin-api'
import { CheckinTabs } from './checkin-tabs'
import { measurementChange, measurementDelete } from './checkin-writes'
import {
  MEASUREMENT_SITES,
  formatCm,
  measurementPatch,
  parseDateParam,
  remainingEdits,
  type MeasurementEdits,
  type Site,
} from './measurements'
import { MeasurementsHistory } from './measurements-history'
import { useAthleteProfile, useMeasurements } from './use-checkin'
import { useDeviceDraft } from './use-device-draft'

/** Sites with an instruction of their own under the field. */
const SITE_HINTS: Partial<Record<Site, 'upperAbdomen' | 'hip' | 'glute'>> = {
  upper_abdomen_cm: 'upperAbdomen',
  hip_cm: 'hip',
  glute_cm: 'glute',
}

/**
 * Body measurements (spec "Measurements"): the form for one date (today by
 * default), saved with "Guardar" through the outbox (changed fields only),
 * "Borrar" for a saved date, and his history with the change per site and
 * the body-fat estimate. Works offline.
 */
export function MeasurementsPage() {
  const { t } = useTranslation()
  const userId = useUserId()
  const [params, setParams] = useSearchParams()
  const today = localDateString(new Date())
  const date = parseDateParam(params.get('on'), today)
  const { query, rows } = useMeasurements()
  const profile = useAthleteProfile()
  const view = queryView(query)

  const openDate = (next: string) =>
    setParams(next === today ? {} : { on: next }, { replace: true })

  return (
    <main className="flex flex-1 flex-col gap-5 py-6">
      <CheckinTabs />
      <h1 className="text-3xl font-semibold tracking-tight">
        {t('measurements.title')}
      </h1>

      <DateField date={date} today={today} onChange={openDate} />

      {view === 'loading' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t('auth.loading')}
        </p>
      ) : (
        <>
          {view !== 'ready' ? (
            <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
              {t('measurements.notLoaded')}
            </p>
          ) : null}
          <MeasurementForm
            key={`${userId}|${date}`}
            userId={userId}
            date={date}
            row={rows.find((row) => row.measured_on === date) ?? null}
          />
        </>
      )}

      <MeasurementsHistory
        rows={rows}
        profile={profile.data}
        current={date}
        onOpen={(next) => {
          openDate(next)
          window.scrollTo({ top: 0 })
        }}
      />
    </main>
  )
}

function DateField({
  date,
  today,
  onChange,
}: {
  date: string
  today: string
  onChange: (date: string) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {t('measurements.date')}
      </label>
      <input
        id={id}
        type="date"
        value={date}
        max={today}
        onChange={(event) => {
          if (event.target.value) onChange(event.target.value)
        }}
        className="h-11 w-full rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
    </div>
  )
}

type Problem = { kind: 'empty' } | { kind: 'invalid'; sites: Site[] } | null

function MeasurementForm({
  userId,
  date,
  row,
}: {
  userId: string
  date: string
  row: MeasurementRowData | null
}) {
  const { t, i18n } = useTranslation()
  const entries = useOutboxEntries()
  // The text of the fields he touched (the others show the saved value),
  // kept as a device draft until saved: it survives a date switch and a
  // reload, and the logout confirmation counts it.
  const {
    loaded,
    draft,
    failed,
    update: updateEdits,
  } = useDeviceDraft<MeasurementEdits>(userId, 'measurements', date)
  const edits: MeasurementEdits = draft ?? {}
  const [problem, setProblem] = useState<Problem>(null)
  const [confirming, setConfirming] = useState(false)
  const busy = useRef(false)
  const [saving, setSaving] = useState(false)
  const key = rowKey('body_measurements', {
    athlete_id: userId,
    measured_on: date,
  })
  const waiting = entries.some((entry) => entry.rowKey === key)
  const language = i18n.language

  /** Runs one write at a time: a double tap enqueues once. */
  async function exclusive(run: () => Promise<void>) {
    if (busy.current) return
    busy.current = true
    setSaving(true)
    try {
      await run()
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  const save = () =>
    exclusive(async () => {
      const saved = edits
      const result = measurementPatch(row, saved, language)
      if (!result.ok) {
        setProblem(
          'empty' in result
            ? { kind: 'empty' }
            : { kind: 'invalid', sites: result.invalid },
        )
        return
      }
      setProblem(null)
      // Enqueued first: the overlay already shows the new values when the
      // saved edits go. Fields typed meanwhile stay.
      if (Object.keys(result.patch).length > 0) {
        await outbox.enqueue(measurementChange(userId, date, result.patch))
      }
      await updateEdits((current) => remainingEdits(current, saved))
    })

  const remove = () =>
    exclusive(async () => {
      setProblem(null)
      const discarded = edits
      await outbox.enqueue(measurementDelete(userId, date))
      await updateEdits((current) => remainingEdits(current, discarded))
    })

  if (!loaded) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t('auth.loading')}
      </p>
    )
  }

  const invalid = problem?.kind === 'invalid' ? problem.sites : []
  const dirty = Object.keys(edits).length > 0

  return (
    <form
      className="space-y-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <p className="text-sm text-muted-foreground">
        {t('measurements.hints.contracted')}
      </p>

      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        {MEASUREMENT_SITES.map((site) => {
          const hint = SITE_HINTS[site]
          return (
            <SiteField
              key={site}
              label={t(`measurements.sites.${site}`)}
              hint={hint ? t(`measurements.hints.${hint}`) : null}
              value={edits[site] ?? formatCm(row?.[site] ?? null, language)}
              invalid={invalid.includes(site)}
              onChange={(text) => {
                void updateEdits((current) => {
                  // Back to the saved text: no longer an edit.
                  const next = { ...current }
                  if (text === formatCm(row?.[site] ?? null, language)) {
                    delete next[site]
                  } else next[site] = text
                  return Object.keys(next).length > 0 ? next : null
                })
                // A corrected field is no longer marked.
                setProblem((current) =>
                  current?.kind === 'invalid'
                    ? {
                        ...current,
                        sites: current.sites.filter((other) => other !== site),
                      }
                    : current,
                )
              }}
            />
          )
        })}
      </div>

      {problem && (problem.kind === 'empty' || problem.sites.length > 0) ? (
        <FormError>
          {problem.kind === 'empty'
            ? t(row ? 'measurements.emptySaved' : 'measurements.empty')
            : t('measurements.invalid')}
        </FormError>
      ) : null}

      {failed ? <FormError>{t('measurements.draftNotKept')}</FormError> : null}

      {dirty ? (
        <p className="text-sm text-muted-foreground">
          {t('measurements.unsaved')}
        </p>
      ) : null}

      {row ? (
        <p
          role="status"
          data-testid="measurements-status"
          className="text-sm text-muted-foreground"
        >
          {waiting ? t('measurements.pending') : t('measurements.saved')}
        </p>
      ) : null}

      <div className="space-y-2">
        <Button
          type="submit"
          size="lg"
          className="h-11 w-full text-base"
          disabled={!dirty || saving}
        >
          {t('measurements.save')}
        </Button>
        {row ? (
          <Button
            type="button"
            variant="destructive"
            size="lg"
            className="h-11 w-full text-base"
            disabled={saving}
            onClick={() => setConfirming(true)}
          >
            {t('measurements.delete.button')}
          </Button>
        ) : null}
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('measurements.delete.title', {
                date: formatShortDate(date, language),
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('measurements.delete.description')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 text-base">
              {t('measurements.delete.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="h-11 text-base"
              onClick={() => void remove()}
            >
              {t('measurements.delete.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  )
}

function SiteField({
  label,
  hint,
  value,
  invalid,
  onChange,
}: {
  label: string
  hint: string | null
  value: string
  invalid: boolean
  onChange: (text: string) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const hintId = `${id}-hint`
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={hint ? hintId : undefined}
          onChange={(event) => onChange(event.target.value)}
          className={cn(
            'h-11 w-full rounded-lg border border-input bg-background pr-10 pl-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20',
          )}
        />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
        >
          {t('measurements.unit')}
        </span>
      </div>
      {hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  )
}
