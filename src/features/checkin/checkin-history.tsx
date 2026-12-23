import { ChevronRightIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import type { CheckinRow } from './checkin-api'
import {
  CHECKIN_GROUPS,
  answersOf,
  summaryFields,
  type AnswerList,
  type ChoiceField,
} from './checkin-answers'
import { formatWeekRange } from './checkin-weeks'
import { answerLabelKey } from './answer-labels'

const LIST_OF = Object.fromEntries(
  CHECKIN_GROUPS.flatMap((group) => group.questions).flatMap((question) =>
    question.kind === 'choice' ? [[question.field, question.list]] : [],
  ),
) as Record<ChoiceField, AnswerList>

/** His check-ins, newest first, each with a one-line summary; tap opens. */
export function CheckinHistory({
  rows,
  current,
  onOpen,
}: {
  rows: readonly CheckinRow[]
  current: string
  onOpen: (week: string) => void
}) {
  const { t, i18n } = useTranslation()
  const sorted = [...rows].sort((a, b) =>
    b.week_starts_on.localeCompare(a.week_starts_on),
  )

  return (
    <section className="space-y-3 border-t pt-5">
      <h2 className="text-xl font-semibold">{t('checkin.history.title')}</h2>
      {sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('checkin.history.empty')}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {sorted.map((row) => {
            const parts = summaryFields(answersOf(row)).map(
              ({ field, value }) =>
                t(`checkin.summary.${field}`, {
                  value: t(answerLabelKey(LIST_OF[field], value)),
                }),
            )
            const isCurrent = row.week_starts_on === current
            return (
              <li key={row.week_starts_on}>
                <button
                  type="button"
                  aria-current={isCurrent ? 'true' : undefined}
                  onClick={() => onOpen(row.week_starts_on)}
                  className={cn(
                    'flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted',
                    isCurrent && 'bg-muted',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">
                      {t('checkin.week.title', {
                        range: formatWeekRange(
                          row.week_starts_on,
                          i18n.language,
                          t('checkin.week.rangeSeparator'),
                        ),
                      })}
                    </span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {parts.length > 0
                        ? parts.join(' · ')
                        : t('checkin.summary.empty')}
                    </span>
                  </span>
                  <ChevronRightIcon
                    aria-hidden
                    className="size-4 text-muted-foreground"
                  />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
