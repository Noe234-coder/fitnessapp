import {
  CheckIcon,
  ChevronDownIcon,
  ExternalLinkIcon,
  PlusIcon,
} from 'lucide-react'
import { useId, useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { isLoggedSet } from './day-status'
import type { ExerciseView } from './exercise-view'
import { formatLastWeek, lastWeekLog } from './last-week'
import type { SetLogRow } from './logs-cache'
import { isComplete } from './session-progress'
import { formatDecimal } from './set-input'
import { SetRow } from './set-row'
import type { SetFields } from './training-writes'
import { useSetFormat } from './use-set-format'

/**
 * One exercise of the workout (spec 2026-12-23): a line while closed, its
 * sets while open. The sets stay mounted when closed, so text that could not
 * be saved (an invalid number) is still there on reopening.
 */
export function ExerciseItem({
  view,
  week,
  open,
  next,
  readOnly,
  disabled,
  headerRef,
  onToggle,
  onSaveSet,
  onRemoveSet,
}: {
  view: ExerciseView
  week: number
  open: boolean
  /** The next exercise with sets left, or null. */
  next: { name: string; go: () => void } | null
  readOnly: boolean
  /** The logs are still loading: inputs shown but not editable. */
  disabled: boolean
  headerRef: Ref<HTMLButtonElement>
  onToggle: () => void
  onSaveSet: (
    setNumber: number,
    existing: SetLogRow | null,
    fields: SetFields,
  ) => void
  onRemoveSet: (setNumber: number, existing: SetLogRow | null) => void
}) {
  const { t, i18n } = useTranslation()
  const format = useSetFormat()
  const bodyId = useId()
  const [extraRows, setExtraRows] = useState(0)
  const [techniqueOpen, setTechniqueOpen] = useState(false)
  const { dayExercise, sets, logged, history, progress } = view
  const exercise = dayExercise.exercise
  const complete = isComplete(progress)

  // An empty row (every field cleared) does not keep an extra set on
  // screen.
  const maxLogged = Math.max(
    0,
    ...logged.filter(isLoggedSet).map((row) => row.set_number),
  )
  const rowCount = Math.max(sets.length, maxLogged, sets.length + extraRows)
  const rows = Array.from({ length: rowCount }, (_, index) => {
    const setNumber = index + 1
    return {
      setNumber,
      prescribed: sets.find((set) => set.set_number === setNumber) ?? null,
      row: logged.find((entry) => entry.set_number === setNumber) ?? null,
    }
  })
  const nextSet = rows.find(({ row }) => (row?.reps ?? null) === null)
  const number = (value: number) => formatDecimal(value, i18n.language)
  const lastFormat = {
    number,
    weekPrefix: (w: number) => t('training.week.short', { week: w }),
  }

  const reps = sets.map(format.reps)
  const summary =
    progress.done > 0
      ? rows
          .filter(({ row }) => (row?.reps ?? null) !== null)
          .map(({ row }) =>
            formatLastWeek(
              {
                week,
                reps: row?.reps ?? null,
                weight_kg: row?.weight_kg ?? null,
              },
              week + 1,
              lastFormat,
            ),
          )
          .join(', ')
      : sets.length === 0
        ? t('training.session.noSets')
        : reps.every((value) => value === reps[0])
          ? t('training.session.setsOf', {
              count: sets.length,
              reps: reps[0],
            })
          : t('training.session.sets', { count: sets.length })

  return (
    <section
      className={cn('-mx-4 px-4', open && 'border-y bg-card pt-2 pb-4')}
      aria-label={exercise?.name}
    >
      <h2>
        <button
          ref={headerRef}
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
          className="flex min-h-14 w-full scroll-mt-28 items-center gap-3 rounded-lg py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {open ? null : (
            <span
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums',
                complete
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'text-muted-foreground',
              )}
            >
              {complete ? (
                <>
                  <CheckIcon className="size-4" strokeWidth={3} aria-hidden />
                  <span className="sr-only">
                    {t('training.session.complete')}
                  </span>
                </>
              ) : progress.done > 0 ? (
                `${progress.done}/${progress.total}`
              ) : (
                <span aria-hidden>{progress.total}</span>
              )}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span
              className={cn(
                'block break-words',
                open
                  ? 'text-xl leading-snug font-semibold tracking-tight'
                  : 'leading-snug font-medium',
              )}
            >
              {exercise?.name}
            </span>
            {open ? null : (
              <span className="block text-sm text-muted-foreground tabular-nums">
                {summary}
              </span>
            )}
          </span>
          <ChevronDownIcon
            aria-hidden
            className={cn(
              'size-5 shrink-0 text-muted-foreground',
              open && 'rotate-180',
            )}
          />
        </button>
      </h2>

      <div id={bodyId} hidden={!open}>
        {exercise?.technique_notes || exercise?.video_url ? (
          <div className="flex gap-1">
            {exercise.technique_notes ? (
              <Button
                type="button"
                variant="ghost"
                className="-ml-2.5 h-11 text-base text-highlight-foreground"
                aria-expanded={techniqueOpen}
                onClick={() => setTechniqueOpen((shown) => !shown)}
              >
                {t('training.session.techniqueNotes')}
                <ChevronDownIcon
                  aria-hidden
                  className={cn(techniqueOpen && 'rotate-180')}
                />
              </Button>
            ) : null}
            {exercise.video_url ? (
              <Button
                asChild
                variant="ghost"
                className={cn(
                  'h-11 text-base text-highlight-foreground',
                  !exercise.technique_notes && '-ml-2.5',
                )}
              >
                <a href={exercise.video_url} target="_blank" rel="noreferrer">
                  {t('training.session.video')}
                  <ExternalLinkIcon aria-hidden />
                </a>
              </Button>
            ) : null}
          </div>
        ) : null}
        {techniqueOpen && exercise?.technique_notes ? (
          <p className="mb-3 rounded-lg bg-muted px-3 py-2.5 text-sm whitespace-pre-line">
            {exercise.technique_notes}
          </p>
        ) : null}
        {dayExercise.notes ? (
          <p className="mb-3 text-sm whitespace-pre-line">
            <span className="font-medium">
              {t('training.session.coachNotes')}:
            </span>{' '}
            {dayExercise.notes}
          </p>
        ) : null}

        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('training.session.noSets')}
          </p>
        ) : (
          <ul>
            {rows.map(({ setNumber, prescribed, row }) => {
              const last = lastWeekLog(history, week, setNumber)
              const isLastExtra =
                setNumber > sets.length && setNumber === rowCount
              return (
                <SetRow
                  key={setNumber}
                  setNumber={setNumber}
                  target={prescribed ? format.target(prescribed) : null}
                  previous={
                    last
                      ? {
                          values: last,
                          text: formatLastWeek(last, week, lastFormat),
                        }
                      : null
                  }
                  logged={row}
                  isNext={!readOnly && nextSet?.setNumber === setNumber}
                  readOnly={readOnly}
                  disabled={disabled}
                  onSave={(fields) => onSaveSet(setNumber, row, fields)}
                  onRemove={
                    isLastExtra && !readOnly
                      ? () => {
                          onRemoveSet(setNumber, row)
                          setExtraRows(Math.max(0, rowCount - 1 - sets.length))
                        }
                      : undefined
                  }
                />
              )
            })}
          </ul>
        )}

        {readOnly ? null : (
          <Button
            type="button"
            variant="ghost"
            className="-ml-2.5 h-11 text-base text-muted-foreground"
            disabled={disabled}
            onClick={() => setExtraRows(rowCount + 1 - sets.length)}
          >
            <PlusIcon aria-hidden />
            {t('training.session.addSet')}
          </Button>
        )}
        {next ? (
          <Button
            type="button"
            variant={complete ? 'default' : 'outline'}
            className="mt-2 h-auto min-h-12 w-full py-2 text-base whitespace-normal"
            onClick={next.go}
          >
            {t('training.session.next', { name: next.name })}
          </Button>
        ) : null}
      </div>
    </section>
  )
}
