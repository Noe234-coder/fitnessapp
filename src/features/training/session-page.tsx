import { ArrowLeftIcon, ChevronDownIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'

import { Button } from '@/components/ui/button'
import { effectiveVersion } from '@/features/builder/prescription'
import { FormError } from '@/features/auth/form-fields'
import { NoConnectionScreen } from '@/features/auth/screens'
import { outbox } from '@/features/sync/sync'

import { DebouncedField } from './debounced-field'
import { ExerciseItem } from './exercise-item'
import { exerciseView } from './exercise-view'
import type { LogsData } from './logs-cache'
import { queryView } from './query-view'
import { RestTimerBar } from './rest-timer-bar'
import { firstIncomplete, nextIncomplete } from './session-progress'
import { SessionSummary } from './session-summary'
import { createSessionWrites, type SessionTarget } from './session-writes'
import { parseSessionNote } from './set-input'
import type { Block, TrainingDay } from './training-api'
import { useSetFormat } from './use-set-format'
import { useBlockLogs, usePlan, useUserId } from './use-training'
import { useWakeLock } from './use-wake-lock'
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
})

/**
 * One training day in one program week (spec 2026-12-23 "Workout screen"):
 * the warm-up and the exercises, one open at a time, with this week's
 * targets, the previous numbers and the inputs. Every change is saved on the
 * phone at once and sent by the outbox. Future weeks are read-only. The
 * athlete shell has no bottom bar here, so every state links back.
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
      <>
        <div className="pt-2">
          <BackLink to="/training" />
        </div>
        <NoConnectionScreen
          onRetry={() => Promise.all([planQuery.refetch(), ...logs.refetch()])}
        />
      </>
    )
  }
  if (planView === 'loading') {
    return (
      <main className="flex flex-1 flex-col gap-4 py-6">
        <BackLink to="/training" />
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

function BackLink({ to, label }: { to: string; label?: string }) {
  const { t } = useTranslation()
  return (
    <Button
      asChild
      variant="ghost"
      className="-ml-2.5 h-11 self-start text-base text-muted-foreground"
    >
      <Link to={to}>
        <ArrowLeftIcon aria-hidden />
        {label ?? t('training.session.back')}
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
  const weekPath = `/training?on=${monday}`
  const readOnly = weekTiming(monday, mondayOf(new Date())) === 'future'
  const session =
    logs?.sessions.find(
      (row) => row.training_day_id === day.id && row.program_week === week,
    ) ?? null
  const target: SessionTarget = { userId, dayId: day.id, week, session }
  // Nothing is edited before the logs are known: a write on top of an
  // unknown session would create it again with today as performed_on.
  const disabled = logs === null
  const finished = Boolean(session?.completed_at)

  const views = day.day_exercises.map((dayExercise) =>
    exerciseView(dayExercise, week, logs, session),
  )
  const progressList = views.map((view) => view.progress)
  const progress = {
    done: progressList.reduce((sum, item) => sum + item.done, 0),
    total: progressList.reduce((sum, item) => sum + item.total, 0),
  }
  const setsLeft = progress.total - progress.done

  // Null until the athlete chooses: then a finished workout opens on its
  // summary. Working in the list pins the list, so a finish that arrives
  // from another device does not take it away while he types.
  const [summaryChosen, setSummaryChosen] = useState<boolean | null>(null)
  const showSummary = finished && !readOnly && (summaryChosen ?? true)
  const pinList = () => {
    if (!showSummary) setSummaryChosen(false)
  }

  // Undefined until he opens or closes one: the first with sets left. Fixed
  // at the first render that has the logs, so logging never moves it.
  const [chosen, setChosen] = useState<number | null>()
  const [initial, setInitial] = useState<number | null>()
  if (initial === undefined && logs !== null) {
    setInitial(firstIncomplete(progressList))
  }
  const openIndex =
    chosen !== undefined
      ? chosen
      : initial !== undefined
        ? initial
        : firstIncomplete(progressList)
  const headers = useRef(new Map<number, HTMLButtonElement>())
  const opened = chosen ?? null
  useEffect(() => {
    const header = opened === null ? undefined : headers.current.get(opened)
    if (!header) return
    // The exercise closed above it changed the page's height.
    header.focus({ preventScroll: true })
    header.scrollIntoView({ block: 'start' })
  }, [opened])

  function openExercise(index: number | null) {
    pinList()
    setChosen(index)
  }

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

  useWakeLock(!readOnly && !showSummary)

  if (showSummary) {
    return (
      <SessionSummary
        dayName={day.name}
        week={week}
        weekPath={weekPath}
        views={views}
        progress={progress}
        onEdit={() => setSummaryChosen(false)}
      />
    )
  }

  const date = new Intl.DateTimeFormat(i18n.language, {
    day: 'numeric',
    month: 'short',
  }).format(toLocalDate(monday))

  return (
    <main className="flex flex-1 flex-col pb-6">
      <header className="sticky top-0 z-10 -mx-4 border-b bg-background px-4 pt-1 pb-3">
        <BackLink to={weekPath} label={t('training.week.label', { week })} />
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words">
            {day.name}
          </h1>
          <p className="shrink-0 text-sm text-muted-foreground tabular-nums">
            {readOnly
              ? t('training.week.of', { date })
              : t('training.session.progress', progress)}
          </p>
        </div>
        {readOnly ? null : (
          <div className="mt-2.5 flex gap-1" aria-hidden>
            {views.map(({ dayExercise, progress: { done, total } }) =>
              total === 0 ? null : (
                <span
                  key={dayExercise.id}
                  className="h-1.5 overflow-hidden rounded-xs bg-border"
                  style={{ flex: total }}
                >
                  <span
                    className="block h-full bg-primary transition-[width] motion-reduce:transition-none"
                    style={{ width: `${(done / total) * 100}%` }}
                  />
                </span>
              ),
            )}
          </div>
        )}
        {saveFailed ? (
          <div className="pt-3">
            <FormError>{t('training.session.saveError')}</FormError>
          </div>
        ) : null}
      </header>

      {readOnly ? (
        <p className="pt-4 text-sm text-muted-foreground">
          {t('training.futureWeek')}
        </p>
      ) : disabled ? (
        <p role="status" className="pt-4 text-sm text-muted-foreground">
          {t('training.session.loadingLogs')}
        </p>
      ) : null}

      <div className="py-2">
        {block.warmup && block.warmup.day_exercises.length > 0 ? (
          <WarmupSection warmup={block.warmup} week={week} />
        ) : null}

        {views.map((view, index) => {
          const nextIndex = readOnly
            ? null
            : nextIncomplete(progressList, index)
          const nextName =
            nextIndex === null
              ? undefined
              : views[nextIndex]?.dayExercise.exercise?.name
          return (
            <ExerciseItem
              key={view.dayExercise.id}
              view={view}
              week={week}
              open={openIndex === index}
              next={
                nextIndex !== null && nextName
                  ? { name: nextName, go: () => openExercise(nextIndex) }
                  : null
              }
              readOnly={readOnly}
              disabled={disabled}
              headerRef={(element) => {
                if (element) headers.current.set(index, element)
                else headers.current.delete(index)
              }}
              onToggle={() => openExercise(openIndex === index ? null : index)}
              onSaveSet={(setNumber, existing, fields) => {
                pinList()
                track(
                  saveSetFields(
                    {
                      ...target,
                      dayExerciseId: view.dayExercise.id,
                      setNumber,
                      existing,
                    },
                    fields,
                  ),
                )
              }}
              onRemoveSet={(setNumber, existing) => {
                pinList()
                track(
                  removeSet({
                    ...target,
                    dayExerciseId: view.dayExercise.id,
                    setNumber,
                    existing,
                  }),
                )
              }}
            />
          )
        })}
      </div>

      {readOnly ? null : (
        <>
          <section className="space-y-3 pt-2">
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
            {finished ? (
              <>
                <Button
                  className="h-12 w-full text-base font-semibold"
                  onClick={() => setSummaryChosen(true)}
                >
                  {t('training.session.viewSummary')}
                </Button>
                <Button
                  variant="outline"
                  className="h-12 w-full text-base"
                  disabled={disabled}
                  onClick={() =>
                    track(saveSessionFields(target, { completed_at: null }))
                  }
                >
                  {t('training.session.reopen')}
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant={setsLeft > 0 ? 'outline' : 'default'}
                  className="h-12 w-full text-base font-semibold"
                  disabled={disabled}
                  onClick={() => {
                    setSummaryChosen(true)
                    track(
                      saveSessionFields(target, {
                        completed_at: new Date().toISOString(),
                      }),
                    )
                  }}
                >
                  {t('training.session.finish')}
                </Button>
                {setsLeft > 0 && !disabled ? (
                  <p className="text-center text-sm text-muted-foreground">
                    {t('training.session.setsLeft', { count: setsLeft })}
                  </p>
                ) : null}
              </>
            )}
          </section>
          <RestTimerBar />
        </>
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
    <details className="group">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-lg py-2 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">{t('training.session.warmup')}</span>
        <ChevronDownIcon
          aria-hidden
          className="size-5 shrink-0 text-muted-foreground group-open:rotate-180"
        />
      </summary>
      <ul className="space-y-3 pb-4">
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
