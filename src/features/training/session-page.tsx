import { ArrowLeftIcon, ExternalLinkIcon, PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'

import { Button } from '@/components/ui/button'
import {
  effectiveVersion,
  formatEffort,
  formatReps,
  type EffortLabelKey,
} from '@/features/builder/prescription'
import { FormError } from '@/features/auth/form-fields'
import { NoConnectionScreen } from '@/features/auth/screens'
import { outbox } from '@/features/sync/sync'

import { isLoggedSet } from './day-status'
import { DebouncedField } from './debounced-field'
import { formatLastWeek, lastWeekLog, type LoggedSet } from './last-week'
import type { LogsData, SessionRow } from './logs-cache'
import { queryView } from './query-view'
import { createSessionWrites, type SessionTarget } from './session-writes'
import { formatDecimal, parseSessionNote } from './set-input'
import { SetRow } from './set-row'
import type {
  Block,
  DayExercise,
  PrescribedSet,
  TrainingDay,
} from './training-api'
import { useBlockLogs, usePlan, useUserId } from './use-training'
import {
  localDateString,
  mondayOf,
  mondayOfProgramWeek,
  toLocalDate,
  weekTiming,
} from './weeks'

const { saveSessionFields, saveSetFields, removeSet } = createSessionWrites({
  outbox,
  today: () => localDateString(new Date()),
  newSetId: () => crypto.randomUUID(),
})

/** The translations a prescribed set needs. */
function useSetFormat() {
  const { t } = useTranslation()
  const effortLabel = (key: EffortLabelKey) => t(key)
  return {
    reps: (set: PrescribedSet) => formatReps(set, t('builder.sets.perSide')),
    target: (set: PrescribedSet) =>
      [
        formatReps(set, t('builder.sets.perSide')),
        formatEffort(set, effortLabel),
      ]
        .filter((part) => part !== '')
        .join(' · '),
  }
}

/**
 * One training day in one program week (spec "Day / session screen"): the
 * warm-up, then each exercise with this week's targets, last week's numbers
 * and the inputs. Every change is saved on the phone at once and sent by
 * the outbox. Future weeks are read-only.
 */
export function SessionPage() {
  const { t } = useTranslation()
  const { trainingDayId = '', week: weekParam = '' } = useParams()
  const week = /^\d{1,2}$/.test(weekParam) ? Number(weekParam) : 0
  const planQuery = usePlan()
  const blocks = planQuery.data?.blocks ?? []
  const logs = useBlockLogs(blocks)
  const block = blocks.find((candidate) =>
    candidate.days.some((day) => day.id === trainingDayId),
  )
  const day = block?.days.find((candidate) => candidate.id === trainingDayId)

  const planView = queryView(planQuery)
  const logsView = block ? logs.viewOf(block.id) : 'loading'
  if (
    planView === 'offline' ||
    (planView === 'ready' && logsView === 'offline')
  ) {
    return (
      <NoConnectionScreen
        onRetry={() => Promise.all([planQuery.refetch(), ...logs.refetch()])}
      />
    )
  }
  if (planView === 'loading') {
    return (
      <main className="flex flex-1 flex-col py-6">
        <p role="status" className="text-sm text-muted-foreground">
          {t('auth.loading')}
        </p>
      </main>
    )
  }
  if (planView === 'error' || logsView === 'error') {
    return (
      <main className="flex flex-1 flex-col gap-4 py-6">
        <BackLink to="/training" />
        <FormError>{t('training.loadError')}</FormError>
        <Button
          variant="outline"
          size="lg"
          className="h-11 w-full text-base"
          onClick={() => {
            void planQuery.refetch()
            logs.refetch()
          }}
        >
          {t('sync.retry')}
        </Button>
      </main>
    )
  }
  if (!block || !day || week < 1) {
    return (
      <main className="flex flex-1 flex-col gap-4 py-6">
        <BackLink to="/training" />
        <p className="text-muted-foreground">
          {t('training.session.notFound')}
        </p>
      </main>
    )
  }
  return (
    <SessionScreen
      // Keyed: another day or week starts with its own row counts.
      key={`${day.id}/${week}`}
      block={block}
      day={day}
      week={week}
      logs={logs.byBlock.get(block.id) ?? null}
    />
  )
}

function BackLink({ to }: { to: string }) {
  const { t } = useTranslation()
  return (
    <Button asChild variant="ghost" size="lg" className="-ml-2.5 self-start">
      <Link to={to}>
        <ArrowLeftIcon aria-hidden />
        {t('training.session.back')}
      </Link>
    </Button>
  )
}

function SessionScreen({
  block,
  day,
  week,
  logs,
}: {
  block: Block
  day: TrainingDay
  week: number
  logs: LogsData | null
}) {
  const { t, i18n } = useTranslation()
  const userId = useUserId()
  const monday = mondayOfProgramWeek(block.starts_on, week)
  const readOnly = weekTiming(monday, mondayOf(new Date())) === 'future'
  const session =
    logs?.sessions.find(
      (row) => row.training_day_id === day.id && row.program_week === week,
    ) ?? null
  const target: SessionTarget = { userId, dayId: day.id, week, session }
  // Nothing is edited before the logs are known: a write on top of an
  // unknown session would create it again with today as performed_on.
  const disabled = logs === null
  // The writes are not awaited by the inputs. One that can't be stored
  // (IndexedDB unavailable, or no Web Crypto outside https) is reported
  // here until a later write succeeds.
  const [saveFailed, setSaveFailed] = useState(false)
  const track = (write: Promise<void>) => {
    write.then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    )
  }
  const date = new Intl.DateTimeFormat(i18n.language, {
    day: 'numeric',
    month: 'short',
  }).format(toLocalDate(monday))

  return (
    <main className="flex flex-1 flex-col gap-5 py-6">
      <div className="space-y-2">
        <BackLink to={`/training?on=${monday}`} />
        <h1 className="text-3xl font-semibold tracking-tight break-words">
          {day.name}
        </h1>
        <p className="text-muted-foreground">
          {t('training.week.label', { week })} ·{' '}
          {t('training.week.of', { date })}
        </p>
        {readOnly ? (
          <p className="text-sm text-muted-foreground">
            {t('training.futureWeek')}
          </p>
        ) : null}
      </div>

      {disabled && !readOnly ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t('training.session.loadingLogs')}
        </p>
      ) : null}

      {saveFailed ? (
        <div className="sticky top-2 z-10">
          <FormError>{t('training.session.saveError')}</FormError>
        </div>
      ) : null}

      {block.warmup && block.warmup.day_exercises.length > 0 ? (
        <WarmupSection warmup={block.warmup} week={week} />
      ) : null}

      {day.day_exercises.map((dayExercise) => (
        <ExerciseCard
          key={dayExercise.id}
          dayExercise={dayExercise}
          week={week}
          logs={logs}
          session={session}
          target={target}
          readOnly={readOnly}
          disabled={disabled}
          track={track}
        />
      ))}

      {readOnly ? null : (
        <section className="space-y-3">
          <h2 className="text-sm font-medium">
            {t('training.session.sessionNote')}
          </h2>
          <DebouncedField
            multiline
            value={session?.notes ?? null}
            parse={parseSessionNote}
            format={(note) => note ?? ''}
            onCommit={(notes) => track(saveSessionFields(target, { notes }))}
            label={t('training.session.sessionNote')}
            invalidMessage=""
            disabled={disabled}
          />
          {session?.completed_at ? (
            <div className="space-y-2">
              <p role="status" className="font-medium">
                {t('training.session.finished')}
              </p>
              <Button
                variant="outline"
                size="lg"
                className="h-11 w-full text-base"
                disabled={disabled}
                onClick={() =>
                  track(saveSessionFields(target, { completed_at: null }))
                }
              >
                {t('training.session.reopen')}
              </Button>
            </div>
          ) : (
            <Button
              size="lg"
              className="h-11 w-full text-base"
              disabled={disabled}
              onClick={() =>
                track(
                  saveSessionFields(target, {
                    completed_at: new Date().toISOString(),
                  }),
                )
              }
            >
              {t('training.session.finish')}
            </Button>
          )}
        </section>
      )}
    </main>
  )
}

function WarmupSection({
  warmup,
  week,
}: {
  warmup: TrainingDay
  week: number
}) {
  const { t } = useTranslation()
  const format = useSetFormat()
  return (
    <details className="rounded-lg border px-4 py-3">
      <summary className="min-h-8 cursor-pointer text-base font-medium">
        {t('training.session.warmup')}
      </summary>
      <ul className="mt-3 space-y-3">
        {warmup.day_exercises.map((dayExercise) => {
          const sets =
            effectiveVersion(dayExercise.exercise_prescriptions, week)
              ?.prescribed_sets ?? []
          const reps = sets.map(format.reps)
          const allSame = reps.every((value) => value === reps[0])
          const summary =
            reps.length === 0
              ? ''
              : allSame
                ? `${reps.length} × ${reps[0]}`
                : reps.join(' · ')
          const notes = [
            dayExercise.notes,
            ...sets.map((set) => set.notes),
          ].filter((note): note is string => Boolean(note))
          return (
            <li key={dayExercise.id} className="space-y-0.5">
              <p className="font-medium">{dayExercise.exercise?.name}</p>
              {summary ? (
                <p className="text-sm text-muted-foreground">{summary}</p>
              ) : null}
              {notes.map((note, index) => (
                <p key={index} className="text-sm text-muted-foreground">
                  {note}
                </p>
              ))}
            </li>
          )
        })}
      </ul>
    </details>
  )
}

function ExerciseCard({
  dayExercise,
  week,
  logs,
  session,
  target,
  readOnly,
  disabled,
  track,
}: {
  dayExercise: DayExercise
  week: number
  logs: LogsData | null
  session: SessionRow | null
  target: SessionTarget
  readOnly: boolean
  /** The logs are still loading: inputs shown but not editable. */
  disabled: boolean
  /** Reports a write's failure (see SessionScreen). */
  track: (write: Promise<void>) => void
}) {
  const { t, i18n } = useTranslation()
  const format = useSetFormat()
  const [extraRows, setExtraRows] = useState(0)
  const exercise = dayExercise.exercise
  const sets =
    effectiveVersion(dayExercise.exercise_prescriptions, week)
      ?.prescribed_sets ?? []

  const logged = session
    ? (logs?.setLogs.filter(
        (row) =>
          row.training_session_id === session.id &&
          row.day_exercise_id === dayExercise.id,
      ) ?? [])
    : []
  // An empty row (every field cleared) keeps its id for the next save, but
  // does not keep an extra set on screen.
  const maxLogged = Math.max(
    0,
    ...logged.filter(isLoggedSet).map((row) => row.set_number),
  )
  const rowCount = Math.max(sets.length, maxLogged, sets.length + extraRows)

  // Earlier weeks of this block, for "last week".
  const weekBySession = new Map(
    (logs?.sessions ?? [])
      .filter(
        (row) =>
          row.training_day_id === target.dayId && row.program_week < week,
      )
      .map((row) => [row.id, row.program_week]),
  )
  const history: LoggedSet[] = (logs?.setLogs ?? []).flatMap((row) => {
    const programWeek = weekBySession.get(row.training_session_id)
    return programWeek !== undefined &&
      row.day_exercise_id === dayExercise.id &&
      isLoggedSet(row)
      ? [{ ...row, program_week: programWeek }]
      : []
  })
  const lastFormat = {
    number: (value: number) => formatDecimal(value, i18n.language),
    weekPrefix: (w: number) => t('training.week.short', { week: w }),
  }

  const rows = Array.from({ length: rowCount }, (_, index) => index + 1)

  return (
    <section className="space-y-2 rounded-lg border px-4 py-3">
      <div className="space-y-1">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold break-words">
            {exercise?.name}
          </h2>
          {exercise?.video_url ? (
            <Button asChild variant="ghost" size="sm" className="h-11 shrink-0">
              <a href={exercise.video_url} target="_blank" rel="noreferrer">
                <ExternalLinkIcon aria-hidden />
                {t('training.session.video')}
              </a>
            </Button>
          ) : null}
        </div>
        {exercise?.technique_notes ? (
          <p className="text-sm whitespace-pre-line text-muted-foreground">
            <span className="font-medium">
              {t('training.session.techniqueNotes')}:
            </span>{' '}
            {exercise.technique_notes}
          </p>
        ) : null}
        {dayExercise.notes ? (
          <p className="text-sm whitespace-pre-line">
            <span className="font-medium">
              {t('training.session.coachNotes')}:
            </span>{' '}
            {dayExercise.notes}
          </p>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('training.session.noSets')}
        </p>
      ) : (
        <ul>
          {rows.map((setNumber) => {
            const prescribed =
              sets.find((set) => set.set_number === setNumber) ?? null
            const row =
              logged.find((candidate) => candidate.set_number === setNumber) ??
              null
            const last = lastWeekLog(history, week, setNumber)
            const isLastExtra =
              setNumber > sets.length && setNumber === rowCount
            const setTarget = {
              ...target,
              dayExerciseId: dayExercise.id,
              setNumber,
            }
            return (
              <SetRow
                key={setNumber}
                setNumber={setNumber}
                target={prescribed ? format.target(prescribed) : null}
                lastWeek={last ? formatLastWeek(last, week, lastFormat) : null}
                logged={row}
                readOnly={readOnly}
                disabled={disabled}
                onSave={(fields) =>
                  track(saveSetFields({ ...setTarget, existing: row }, fields))
                }
                onRemove={
                  isLastExtra && !readOnly
                    ? () => {
                        track(removeSet({ ...setTarget, existing: row }))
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
          variant="outline"
          className="h-11 w-full text-base"
          disabled={disabled}
          onClick={() => setExtraRows(rowCount + 1 - sets.length)}
        >
          <PlusIcon aria-hidden />
          {t('training.session.addSet')}
        </Button>
      )}
    </section>
  )
}
