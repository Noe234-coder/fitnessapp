import { TargetIcon } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { parseIsoDate, toIsoDate } from '@/features/athletes/next-monday'
import { FormError, TextField } from '@/features/auth/form-fields'
import { LoadError, Loading } from '@/features/builder/builder-ui'
import { useTrainerId } from '@/features/library/library-api'

import { DiffLine, MacroLine } from './macro-text'
import { diffMacros, latestTargets, type Macros } from './macros'
import {
  saveDailyTargets,
  useMacroTargets,
  useNutritionMutation,
  type MacroTarget,
} from './nutrition-api'
import { nutritionErrorKey } from './nutrition-errors'
import { DialogCancelButton, PendingDialog } from './pending-dialog'
import { useDialogPending } from './pending-dialog-context'

/** A `YYYY-MM-DD` date as the locale writes it ("14 dic 2026"). */
function formatDate(iso: string, locale: string): string {
  const date = parseIsoDate(iso)
  return date
    ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date)
    : iso
}

function targetMacros(row: MacroTarget): Macros {
  return { protein: row.protein_g, carbs: row.carbs_g, fat: row.fat_g }
}

/**
 * The plan's daily totals (D9): training days and rest days, each against
 * the latest saved daily target, and "save as daily target".
 */
export function TotalsPanel({
  athleteId,
  totals,
}: {
  athleteId: string
  totals: { training: Macros; rest: Macros }
}) {
  const { t, i18n } = useTranslation()
  const targets = useMacroTargets(athleteId)
  const [saveOpen, setSaveOpen] = useState(false)
  const today = toIsoDate(new Date())
  const latest = latestTargets(targets.data ?? [], today)

  return (
    <section
      className="space-y-3 rounded-xl border bg-muted/30 p-3"
      aria-labelledby="meal-plan-totals-title"
    >
      <h2 id="meal-plan-totals-title" className="text-lg font-semibold">
        {t('nutrition.totals.title')}
      </h2>
      {(['training', 'rest'] as const).map((dayType) => {
        const target = latest[dayType]
        return (
          <div key={dayType} className="space-y-0.5">
            <p className="text-sm font-medium">
              {t(
                dayType === 'training'
                  ? 'nutrition.totals.training'
                  : 'nutrition.totals.rest',
              )}
            </p>
            <MacroLine macros={totals[dayType]} className="block text-base" />
            {target ? (
              <p className="text-sm text-muted-foreground">
                {t(
                  target.effective_on > today
                    ? 'nutrition.totals.vsFutureTarget'
                    : 'nutrition.totals.vsTarget',
                  { date: formatDate(target.effective_on, i18n.language) },
                )}{' '}
                <DiffLine
                  diff={diffMacros(totals[dayType], targetMacros(target))}
                />
              </p>
            ) : null}
          </div>
        )
      })}
      {targets.isSuccess && !latest.training && !latest.rest ? (
        <p className="text-sm text-muted-foreground">
          {t('nutrition.totals.noTarget')}
        </p>
      ) : null}
      <Button
        type="button"
        size="lg"
        className="h-11 w-full text-base"
        onClick={() => setSaveOpen(true)}
      >
        <TargetIcon aria-hidden />
        {t('nutrition.totals.save')}
      </Button>
      <TargetDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        athleteId={athleteId}
        totals={totals}
      />
    </section>
  )
}

function TargetDialog({
  open,
  onOpenChange,
  athleteId,
  totals,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  athleteId: string
  totals: { training: Macros; rest: Macros }
}) {
  const { t } = useTranslation()
  return (
    <PendingDialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="text-lg">
            {t('nutrition.totals.saveTitle')}
          </DialogTitle>
          <DialogDescription>
            {t('nutrition.totals.saveDescription')}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <TargetForm
            athleteId={athleteId}
            totals={totals}
            onSaved={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </PendingDialog>
  )
}

function TargetForm({
  athleteId,
  totals,
  onSaved,
}: {
  athleteId: string
  totals: { training: Macros; rest: Macros }
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const trainerId = useTrainerId()
  const noteId = useId()
  // The device's local date: "today" for the trainer.
  const [effectiveOn, setEffectiveOn] = useState(() => toIsoDate(new Date()))
  const [note, setNote] = useState('')
  const [dateInvalid, setDateInvalid] = useState(false)
  const save = useNutritionMutation(saveDailyTargets)
  useDialogPending(save.isPending)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (parseIsoDate(effectiveOn) === null) {
      setDateInvalid(true)
      return
    }
    setDateInvalid(false)
    const trimmed = note.trim()
    save.mutate(
      {
        trainerId,
        athleteId,
        effectiveOn,
        note: trimmed === '' ? null : trimmed,
        training: totals.training,
        rest: totals.rest,
      },
      { onSuccess: onSaved },
    )
  }

  return (
    <form noValidate className="space-y-4" onSubmit={submit}>
      <div className="space-y-1 text-sm">
        <p>
          <span className="text-muted-foreground">
            {t('nutrition.totals.training')}:{' '}
          </span>
          <MacroLine macros={totals.training} />
        </p>
        <p>
          <span className="text-muted-foreground">
            {t('nutrition.totals.rest')}:{' '}
          </span>
          <MacroLine macros={totals.rest} />
        </p>
      </div>
      <TextField
        label={t('nutrition.totals.effectiveOn')}
        type="date"
        value={effectiveOn}
        onChange={(event) => setEffectiveOn(event.target.value)}
        error={dateInvalid ? t('nutrition.totals.dateRequired') : null}
      />
      <div className="space-y-1.5">
        <label htmlFor={noteId} className="text-sm font-medium">
          {t('nutrition.totals.note')}
        </label>
        <Textarea
          id={noteId}
          rows={2}
          placeholder={t('nutrition.totals.notePlaceholder')}
          className="min-h-16 text-base md:text-base"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        {t('nutrition.totals.overwriteHint')}
      </p>
      {save.isError ? (
        <FormError>{t(nutritionErrorKey(save.error))}</FormError>
      ) : null}
      <DialogFooter>
        <DialogCancelButton />
        <Button
          type="submit"
          size="lg"
          className="h-11 text-base"
          disabled={save.isPending}
        >
          {t(save.isPending ? 'nutrition.saving' : 'nutrition.save')}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** The saved daily targets, newest first. Read-only. */
export function TargetHistory({ athleteId }: { athleteId: string }) {
  const { t, i18n } = useTranslation()
  const targets = useMacroTargets(athleteId)

  return (
    <section className="space-y-3" aria-labelledby="meal-plan-history-title">
      <h2 id="meal-plan-history-title" className="text-lg font-semibold">
        {t('nutrition.history.title')}
      </h2>
      {targets.isPending ? (
        <Loading />
      ) : targets.isError ? (
        <LoadError
          message={t('nutrition.history.loadError')}
          onRetry={() => void targets.refetch()}
        />
      ) : targets.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('nutrition.history.empty')}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {targets.data.map((row) => {
            return (
              <li key={row.id} className="space-y-0.5 px-4 py-2">
                <p className="text-sm font-medium">
                  {formatDate(row.effective_on, i18n.language)} ·{' '}
                  {t(
                    row.day_type === 'training'
                      ? 'nutrition.totals.training'
                      : 'nutrition.totals.rest',
                  )}
                </p>
                <MacroLine
                  macros={targetMacros(row)}
                  className="block text-sm"
                />
                {row.note ? (
                  <p className="text-sm whitespace-pre-line text-muted-foreground">
                    {row.note}
                  </p>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
