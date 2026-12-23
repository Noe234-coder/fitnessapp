import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { useAthleteMesocycles } from '@/features/athletes/athletes-api'
import {
  formatEffort,
  formatReps,
  type EffortLabelKey,
} from '@/features/builder/prescription'
import { useTrainerId } from '@/features/library/library-api'
import {
  dayStatus,
  isLoggedSet,
  type DayStatus,
} from '@/features/training/day-status'
import { formatLastWeek } from '@/features/training/last-week'
import {
  formatDecimal,
  parseNoteInput,
  parseRepsInput,
  parseWeightInput,
} from '@/features/training/set-input'
import {
  blockInEffect,
  programWeekOf,
  weekTiming,
  type WeekTiming,
} from '@/features/training/weeks'

import { CorrectionField } from './correction-field'
import {
  blockQuery,
  correct,
  useBlockLogs,
  useReviewMutation,
  type Correction,
  type ReviewDay,
  type ReviewPrescribedSet,
  type ReviewSession,
  type ReviewSetLogRow,
} from './review-api'
import { exerciseRows } from './training-week'
import { useReviewWeek, useShortDate } from './use-review-week'
import { QueryState, WeekNav } from './week-nav'

type SetFields = Extract<Correction, { table: 'set_logs' }>['fields']

const STATUS_VARIANT: Record<DayStatus, 'default' | 'secondary' | 'outline'> = {
  done: 'default',
  incomplete: 'secondary',
  pending: 'outline',
  skipped: 'outline',
}

/**
 * Entreno (spec "Entreno"): the shown week of his block in effect (step 8's
 * rule over his own blocks only), each training day's status, date and
 * note, and per exercise the sets vs targets with last week's numbers.
 * Reps, kg and the note of a logged set can be corrected in place.
 */
export function TrainingTab({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation()
  const trainerId = useTrainerId()
  const { monday, todayMonday } = useReviewWeek()
  const mesocycles = useAthleteMesocycles(athleteId)
  const inEffect = mesocycles.data
    ? blockInEffect(mesocycles.data, monday)
    : null
  const block = useQuery(blockQuery(trainerId, inEffect?.id ?? ''))
  const days = block.data?.days ?? []
  const logs = useBlockLogs(
    athleteId,
    block.data?.id ?? '',
    days.map((day) => day.id),
  )
  const week =
    inEffect?.starts_on != null
      ? programWeekOf(inEffect.starts_on, monday)
      : null

  let content
  if (mesocycles.isPending || mesocycles.isError) {
    content = (
      <QueryState
        pending={mesocycles.isPending}
        error={mesocycles.isError}
        onRetry={() => void mesocycles.refetch()}
      />
    )
  } else if (!inEffect || week === null) {
    content = (
      <p className="text-muted-foreground">{t('review.training.noBlock')}</p>
    )
  } else if (
    block.isPending ||
    block.isError ||
    logs.isPending ||
    logs.isError
  ) {
    content = (
      <QueryState
        pending={block.isPending || logs.isPending}
        error={block.isError || logs.isError}
        onRetry={() => {
          void block.refetch()
          void logs.refetch()
        }}
      />
    )
  } else if (days.length === 0) {
    content = (
      <p className="text-muted-foreground">{t('review.training.noDays')}</p>
    )
  } else {
    content = (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {t('review.training.correctionHint')}
        </p>
        {days.map((day) => (
          <DayCard
            key={day.id}
            day={day}
            week={week}
            timing={weekTiming(monday, todayMonday)}
            sessions={logs.data.sessions.filter(
              (row) => row.training_day_id === day.id,
            )}
            setLogs={logs.data.setLogs}
          />
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <WeekNav
        title={
          inEffect && week !== null
            ? t('review.training.blockWeek', { name: inEffect.name, week })
            : undefined
        }
      />
      {content}
    </div>
  )
}

function DayCard({
  day,
  week,
  timing,
  sessions,
  setLogs,
}: {
  day: ReviewDay
  week: number
  timing: WeekTiming
  /** The day's sessions, every week. */
  sessions: ReviewSession[]
  setLogs: ReviewSetLogRow[]
}) {
  const { t } = useTranslation()
  const shortDate = useShortDate()
  const session = sessions.find((row) => row.program_week === week) ?? null
  const setCount = session
    ? setLogs.filter(
        (row) => row.training_session_id === session.id && isLoggedSet(row),
      ).length
    : 0
  const status = dayStatus(
    session ? { completed_at: session.completed_at, setCount } : null,
    timing,
  )

  return (
    <section className="space-y-3 rounded-lg border bg-card px-4 py-3">
      <div className="space-y-1">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg font-semibold break-words">{day.name}</h3>
          <Badge variant={STATUS_VARIANT[status]}>
            {t(`training.status.${status}`)}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          {session
            ? t('review.training.performedOn', {
                date: shortDate(session.performed_on),
              })
            : t('review.training.noSession')}
        </p>
        {session?.notes ? (
          <p className="text-sm whitespace-pre-line">
            <span className="font-medium">
              {t('review.training.sessionNote')}:
            </span>{' '}
            {session.notes}
          </p>
        ) : null}
      </div>
      {day.day_exercises.map((dayExercise) => (
        <ExerciseBlock
          key={dayExercise.id}
          name={dayExercise.exercise?.name ?? ''}
          rows={exerciseRows({
            dayExercise,
            week,
            sessionId: session?.id ?? null,
            sessions,
            setLogs,
          })}
          week={week}
        />
      ))}
    </section>
  )
}

function ExerciseBlock({
  name,
  rows,
  week,
}: {
  name: string
  rows: ReturnType<typeof exerciseRows<ReviewPrescribedSet, ReviewSetLogRow>>
  week: number
}) {
  const { t, i18n } = useTranslation()
  const save = useReviewMutation(correct)
  const effortLabel = (key: EffortLabelKey) => t(key)
  const target = (set: ReviewPrescribedSet) =>
    [formatReps(set, t('builder.sets.perSide')), formatEffort(set, effortLabel)]
      .filter((part) => part !== '')
      .join(' · ')
  const number = (value: number | null) => formatDecimal(value, i18n.language)
  const lastFormat = {
    number: (value: number) => formatDecimal(value, i18n.language),
    weekPrefix: (w: number) => t('training.week.short', { week: w }),
  }

  return (
    <div className="space-y-1 border-t pt-2">
      <h4 className="font-medium break-words">{name}</h4>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('review.training.noSets')}
        </p>
      ) : (
        <ul className="space-y-2">
          {rows.map(({ logged, ...row }) => (
            <li key={row.setNumber} className="space-y-0.5">
              <p className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground">
                  {t('review.training.set', { number: row.setNumber })}
                </span>{' '}
                ·{' '}
                {row.prescribed
                  ? target(row.prescribed)
                  : t('review.training.extraSet')}
                {row.last ? (
                  <>
                    {' '}
                    ·{' '}
                    {t('review.training.lastWeek', {
                      value: formatLastWeek(row.last, week, lastFormat),
                    })}
                  </>
                ) : null}
              </p>
              {logged ? (
                <SetCorrection
                  key={logged.id}
                  logged={logged}
                  setNumber={row.setNumber}
                  number={number}
                  onSave={(fields) =>
                    save.mutateAsync({
                      table: 'set_logs',
                      id: logged.id,
                      fields,
                    })
                  }
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  {t('review.training.noLog')}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function SetCorrection({
  logged,
  setNumber,
  number,
  onSave,
}: {
  logged: ReviewSetLogRow
  setNumber: number
  number: (value: number | null) => string
  onSave: (fields: SetFields) => Promise<void>
}) {
  const { t } = useTranslation()
  const label = (field: string) =>
    `${t('review.training.setLabel', { number: setNumber })} · ${field}`
  return (
    <div className="grid grid-cols-[4.5rem_5rem_minmax(0,1fr)] items-start gap-1.5">
      <CorrectionField
        value={logged.reps}
        parse={parseRepsInput}
        format={number}
        inputMode="decimal"
        label={label(t('review.training.reps'))}
        onSave={(reps) => onSave({ reps })}
        placeholder={t('review.training.reps')}
        className="border-input"
      />
      <CorrectionField
        value={logged.weight_kg}
        parse={parseWeightInput}
        format={number}
        inputMode="decimal"
        label={label(t('review.training.kg'))}
        onSave={(weight_kg) => onSave({ weight_kg })}
        placeholder={t('review.training.kg')}
        className="border-input"
      />
      <CorrectionField
        value={logged.note}
        parse={parseNoteInput}
        format={(note) => note ?? ''}
        label={label(t('review.training.note'))}
        onSave={(note) => onSave({ note })}
        placeholder={t('review.training.note')}
        className="border-input"
      />
    </div>
  )
}
