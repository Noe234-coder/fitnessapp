import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from './builder-ui'

/**
 * The last week the picker reaches. His blocks are open-ended (D5) but use
 * about 24 week slots; this only keeps a runaway tap far from the smallint.
 */
const MAX_WEEK = 99

/** The Monday of program week `week` of a block starting on `startsOn` (D6). */
function weekStart(startsOn: string, week: number): Date {
  const [year = 0, month = 1, day = 1] = startsOn.split('-').map(Number)
  return new Date(year, month - 1, day + 7 * (week - 1))
}

/**
 * Chooses the program week whose sets the builder shows and edits. Weeks
 * go from 1 to MAX_WEEK. For an athlete's block with a start date it also
 * shows the week's Monday and marks the current week.
 */
export function WeekPicker({
  week,
  onChange,
  startsOn,
  currentWeek,
}: {
  week: number
  onChange: (week: number) => void
  /** The block's start date (`YYYY-MM-DD`), or null for a template. */
  startsOn: string | null
  /** The program week of today, or null for a template. */
  currentWeek: number | null
}) {
  const { t, i18n } = useTranslation()
  const date =
    startsOn === null
      ? null
      : new Intl.DateTimeFormat(i18n.language, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        }).format(weekStart(startsOn, week))

  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border bg-card p-1">
      <IconButton
        label={t('builder.week.previous')}
        disabled={week <= 1}
        onClick={() => onChange(Math.max(1, week - 1))}
      >
        <ChevronLeftIcon className="size-5" aria-hidden />
      </IconButton>
      <div className="min-w-0 text-center" aria-live="polite">
        <p className="text-lg font-semibold">
          {t('builder.week.label', { week })}
        </p>
        {date !== null || week === currentWeek ? (
          <p className="text-sm text-muted-foreground">
            {[
              date === null ? null : t('builder.week.startsOn', { date }),
              week === currentWeek ? t('builder.week.current') : null,
            ]
              .filter((part) => part !== null)
              .join(' · ')}
          </p>
        ) : null}
      </div>
      <IconButton
        label={t('builder.week.next')}
        disabled={week >= MAX_WEEK}
        onClick={() => onChange(Math.min(MAX_WEEK, week + 1))}
      >
        <ChevronRightIcon className="size-5" aria-hidden />
      </IconButton>
    </div>
  )
}
