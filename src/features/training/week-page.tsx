import { ChevronLeftIcon, ChevronRightIcon, HomeIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/auth-context'
import { FormError } from '@/features/auth/form-fields'
import { NoConnectionScreen } from '@/features/auth/screens'
import { LogoutButton } from '@/features/sync/logout-button'
import { SyncErrors, SyncIndicator } from '@/features/sync/sync-status'

import { dayStatus, isLoggedSet, type DayStatus } from './day-status'
import type { LogsData } from './logs-cache'
import { queryView } from './query-view'
import type { Block } from './training-api'
import { useBlockLogs, usePlan } from './use-training'
import {
  addDays,
  blockCandidates,
  blockInEffect,
  mondayOf,
  parseMondayParam,
  programWeekOf,
  toLocalDate,
  weekTiming,
  type WeekTiming,
} from './weeks'

const STATUS_VARIANT: Record<DayStatus, 'default' | 'secondary' | 'outline'> = {
  done: 'default',
  incomplete: 'secondary',
  pending: 'outline',
  skipped: 'outline',
}

/** Finds a training day's name in the cached blocks. */
function dayNameIn(blocks: readonly Block[]) {
  return (trainingDayId: string) =>
    blocks
      .flatMap((block) => block.days)
      .find((day) => day.id === trainingDayId)?.name ?? null
}

/**
 * The athlete's week (spec "Week view"): the block in effect for the shown
 * week, its training days with their status, arrows to other weeks, the
 * sync indicator and the changes that could not be sent. Everything comes
 * from the cache, so it works offline.
 */
export function WeekPage() {
  const { t, i18n } = useTranslation()
  const { role } = useAuth()
  const [params, setParams] = useSearchParams()
  const todayMonday = mondayOf(new Date())
  const monday = parseMondayParam(params.get('on')) ?? todayMonday
  const planQuery = usePlan()
  const summaries = planQuery.data?.summaries ?? []
  const blocks = planQuery.data?.blocks ?? []
  const logs = useBlockLogs(blocks)
  const inEffect = blockInEffect(summaries, monday)
  // Only the trees of the blocks around this week are on the phone.
  const block = inEffect
    ? (blocks.find((candidate) => candidate.id === inEffect.id) ?? null)
    : null
  const week = block ? programWeekOf(block.starts_on, monday) : null
  const timing = weekTiming(monday, todayMonday)

  const formatDate = (date: string) =>
    new Intl.DateTimeFormat(i18n.language, {
      day: 'numeric',
      month: 'short',
    }).format(toLocalDate(date))

  const goTo = (next: string) =>
    setParams(next === todayMonday ? {} : { on: next }, { replace: true })

  const planView = queryView(planQuery)
  if (planView === 'offline') {
    return <NoConnectionScreen onRetry={() => planQuery.refetch()} />
  }

  let content
  if (planView === 'loading') {
    content = (
      <p role="status" className="text-sm text-muted-foreground">
        {t('auth.loading')}
      </p>
    )
  } else if (planView === 'error') {
    content = (
      <div className="space-y-3">
        <FormError>{t('training.loadError')}</FormError>
        <Button
          variant="outline"
          size="lg"
          className="h-11 w-full text-base"
          onClick={() => void planQuery.refetch()}
        >
          {t('sync.retry')}
        </Button>
      </div>
    )
  } else if (blockCandidates(summaries).length === 0) {
    content = <p className="text-muted-foreground">{t('training.noBlock')}</p>
  } else if (inEffect && !block) {
    content = (
      <p className="text-muted-foreground">{t('training.blockNotKept')}</p>
    )
  } else if (!block || week === null) {
    const first = blockCandidates(summaries).at(-1)?.starts_on ?? monday
    content = (
      <p className="text-muted-foreground">
        {t('training.beforeBlock', { date: formatDate(first) })}
      </p>
    )
  } else if (block.days.length === 0) {
    content = <p className="text-muted-foreground">{t('training.noDays')}</p>
  } else {
    content = (
      <DayList
        block={block}
        week={week}
        timing={timing}
        logs={logs.byBlock.get(block.id) ?? null}
      />
    )
  }

  return (
    <main className="flex flex-1 flex-col gap-5 py-6">
      <div className="space-y-2">
        {role === 'trainer' ? (
          <Button asChild variant="ghost" size="lg" className="-ml-2.5">
            <Link to="/">
              <HomeIcon aria-hidden />
              {t('training.home')}
            </Link>
          </Button>
        ) : null}
        <h1 className="text-3xl font-semibold tracking-tight">
          {t('training.title')}
        </h1>
        {block ? <p className="text-muted-foreground">{block.name}</p> : null}
      </div>

      <div className="flex items-center justify-between gap-2 rounded-lg border p-1">
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t('training.week.previous')}
          onClick={() => goTo(addDays(monday, -7))}
        >
          <ChevronLeftIcon className="size-5" aria-hidden />
        </Button>
        <div className="min-w-0 text-center" aria-live="polite">
          {week !== null ? (
            <p className="text-lg font-semibold">
              {t('training.week.label', { week })}
            </p>
          ) : null}
          <p className="text-sm text-muted-foreground">
            {t('training.week.of', { date: formatDate(monday) })}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t('training.week.next')}
          onClick={() => goTo(addDays(monday, 7))}
        >
          <ChevronRightIcon className="size-5" aria-hidden />
        </Button>
      </div>
      {monday !== todayMonday ? (
        <Button
          variant="link"
          className="-mt-3 h-11 self-center text-base"
          onClick={() => goTo(todayMonday)}
        >
          {t('training.week.current')}
        </Button>
      ) : null}

      <SyncIndicator />
      <SyncErrors dayName={dayNameIn(blocks)} />

      {content}

      {role !== 'trainer' ? (
        <div className="mt-auto pt-4">
          <LogoutButton />
        </div>
      ) : null}
    </main>
  )
}

function DayList({
  block,
  week,
  timing,
  logs,
}: {
  block: Block
  week: number
  timing: WeekTiming
  logs: LogsData | null
}) {
  const { t } = useTranslation()

  function statusOf(dayId: string): DayStatus | null {
    if (!logs) return null
    const session = logs.sessions.find(
      (row) => row.training_day_id === dayId && row.program_week === week,
    )
    const setCount = session
      ? logs.setLogs.filter(
          (row) => row.training_session_id === session.id && isLoggedSet(row),
        ).length
      : 0
    return dayStatus(
      session ? { completed_at: session.completed_at, setCount } : null,
      timing,
    )
  }

  return (
    <div className="space-y-3">
      {timing === 'future' ? (
        <p className="text-sm text-muted-foreground">
          {t('training.futureWeek')}
        </p>
      ) : null}
      <ul className="space-y-2">
        {block.days.map((day) => {
          const status = statusOf(day.id)
          return (
            <li key={day.id}>
              <Link
                to={`/training/${day.id}/week/${week}`}
                className="flex min-h-14 items-center justify-between gap-3 rounded-lg border px-4 py-3 text-base font-medium hover:bg-muted"
              >
                <span className="min-w-0 break-words">{day.name}</span>
                {status ? (
                  <Badge variant={STATUS_VARIANT[status]}>
                    {t(`training.status.${status}`)}
                  </Badge>
                ) : null}
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
