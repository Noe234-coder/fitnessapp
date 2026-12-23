import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'

import { exerciseImprovement, type ExerciseView } from './exercise-view'
import type { SetValue } from './improvements'
import { formatLastWeek } from './last-week'
import type { Progress } from './session-progress'
import { formatDecimal } from './set-input'

/** A finished workout (spec 2026-12-23 "Summary"). */
export function SessionSummary({
  dayName,
  week,
  weekPath,
  views,
  progress,
  onEdit,
}: {
  dayName: string
  week: number
  weekPath: string
  views: readonly ExerciseView[]
  progress: Progress
  onEdit: () => void
}) {
  const { t, i18n } = useTranslation()
  const number = (value: number) => formatDecimal(value, i18n.language)
  const text = (value: SetValue) =>
    formatLastWeek({ week, ...value }, week + 1, {
      number,
      weekPrefix: () => '',
    })
  const improved = views.flatMap((view) => {
    const improvement = exerciseImprovement(view, week)
    return improvement ? [{ view, improvement }] : []
  })
  const hasHistory = views.some((view) => view.history.length > 0)

  // It replaces the list, which was scrolled to its end.
  useEffect(() => {
    // Braces: newer browsers return a promise here, not a cleanup.
    window.scrollTo(0, 0)
  }, [])

  return (
    <main className="flex flex-1 flex-col gap-6 py-6">
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight break-words">
          {t('training.summary.title', { day: dayName })}
        </h1>
        <p className="text-muted-foreground">
          {t('training.summary.logged', progress)}
        </p>
      </div>
      {improved.length > 0 ? (
        <section className="space-y-2">
          <h2 className="font-semibold">
            {t('training.summary.improved', { count: improved.length })}
          </h2>
          <ul>
            {improved.map(({ view, improvement }) => (
              <li
                key={view.dayExercise.id}
                className="flex items-center justify-between gap-4 border-t py-3"
              >
                <div className="min-w-0">
                  <p className="break-words">
                    {view.dayExercise.exercise?.name}
                  </p>
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {t('training.summary.change', {
                      before: text(improvement.before),
                      now: text(improvement.now),
                    })}
                  </p>
                </div>
                <p className="shrink-0 font-semibold text-highlight-foreground tabular-nums">
                  {improvement.kind === 'kg'
                    ? t('training.summary.kg', {
                        amount: number(improvement.amount),
                      })
                    : t('training.summary.reps', {
                        count: improvement.amount,
                        amount: number(improvement.amount),
                      })}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p>
          {t(hasHistory ? 'training.summary.none' : 'training.summary.first')}
        </p>
      )}
      <div className="mt-auto space-y-2">
        <Button asChild className="h-12 w-full text-base font-semibold">
          <Link to={weekPath}>{t('training.session.back')}</Link>
        </Button>
        <Button
          variant="outline"
          className="h-12 w-full text-base"
          onClick={onEdit}
        >
          {t('training.summary.edit')}
        </Button>
      </div>
    </main>
  )
}
