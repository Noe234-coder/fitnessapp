import { CheckIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { DiffLine, MacroLine } from '@/features/nutrition/macro-text'
import { diffMacros } from '@/features/nutrition/macros'
import { useMacroTargets } from '@/features/nutrition/nutrition-api'

import { isTrainingDate, mealsDay } from './meals-day'
import {
  useMealPlans,
  useMealWeek,
  type ReviewMeal,
  type ReviewMealLog,
  type ReviewMealPlan,
} from './review-api'
import { useReviewWeek, useShortDate } from './use-review-week'
import { weekDates } from './week-rows'
import { QueryState, WeekNav } from './week-nav'

/**
 * Comidas (spec "Comidas"), read only: per day of the shown week, the
 * active plan's meals with the tick and the chosen option, ticks of an
 * older plan, and eaten vs target. The day type is the automatic one.
 */
export function MealsTab({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation()
  const { monday } = useReviewWeek()
  const plans = useMealPlans(athleteId)
  const week = useMealWeek(athleteId, monday)
  const targets = useMacroTargets(athleteId)

  const pending = plans.isPending || week.isPending || targets.isPending
  const error = plans.isError || week.isError || targets.isError

  let content
  if (pending || error) {
    content = (
      <QueryState
        pending={pending}
        error={error}
        onRetry={() => {
          void plans.refetch()
          void week.refetch()
          void targets.refetch()
        }}
      />
    )
  } else {
    const hasActive = plans.data.some((plan) => plan.status === 'active')
    content = (
      <div className="space-y-4">
        {hasActive ? null : (
          <p className="text-muted-foreground">{t('review.meals.noPlan')}</p>
        )}
        <p className="text-sm text-muted-foreground">
          {t('review.meals.autoNote')}
        </p>
        {weekDates(monday).map((date) => (
          <DayCard
            key={date}
            date={date}
            plans={plans.data}
            logs={week.data.logs.filter((log) => log.logged_on === date)}
            training={isTrainingDate(week.data.sessions, date)}
            targets={targets.data}
          />
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <WeekNav />
      {content}
    </div>
  )
}

function DayCard({
  date,
  plans,
  logs,
  training,
  targets,
}: {
  date: string
  plans: ReviewMealPlan[]
  logs: ReviewMealLog[]
  training: boolean
  targets: Parameters<typeof mealsDay>[0]['targets']
}) {
  const { t, i18n } = useTranslation()
  const shortDate = useShortDate()
  const weekday = new Intl.DateTimeFormat(i18n.language, {
    weekday: 'long',
  }).format(new Date(`${date}T12:00:00`))
  const day = mealsDay<ReviewMeal, ReviewMealLog>({
    plans,
    logs,
    dayType: training ? 'training' : 'rest',
    targets,
    date,
  })
  const optionNumber = (meal: ReviewMeal, optionId: string | null) => {
    const index = meal.meal_options.findIndex(
      (option) => option.id === optionId,
    )
    return index < 0 ? null : index + 1
  }

  return (
    <section className="space-y-2 rounded-lg border px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold first-letter:uppercase">
          {weekday}{' '}
          <span className="font-normal text-muted-foreground">
            {shortDate(date)}
          </span>
        </h3>
        <Badge variant={training ? 'default' : 'outline'}>
          {t(training ? 'review.meals.training' : 'review.meals.rest')}
        </Badge>
      </div>

      {day.meals.length > 0 ? (
        <ul className="space-y-1 text-sm">
          {day.meals.map(({ meal, log }) => {
            const number = log ? optionNumber(meal, log.meal_option_id) : null
            return (
              <li key={meal.id} className="flex items-center gap-2">
                {log ? (
                  <CheckIcon
                    className="size-4 shrink-0 text-primary"
                    aria-label={t('review.meals.ticked')}
                  />
                ) : (
                  <span
                    className="size-4 shrink-0 rounded-full border"
                    aria-label={t('review.meals.notTicked')}
                    role="img"
                  />
                )}
                <span className={log ? 'font-medium' : 'text-muted-foreground'}>
                  {meal.name}
                </span>
                {number !== null ? (
                  <span className="text-muted-foreground">
                    · {t('review.meals.option', { number })}
                  </span>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}

      {day.olderTicks.length > 0 ? (
        <div className="space-y-1 text-sm">
          <p className="font-medium">{t('review.meals.olderTitle')}</p>
          <ul className="space-y-1">
            {day.olderTicks.map(({ meal, log }) => {
              const number = meal
                ? optionNumber(meal, log.meal_option_id)
                : null
              return (
                <li key={log.meal_id} className="flex items-center gap-2">
                  <CheckIcon
                    className="size-4 shrink-0 text-primary"
                    aria-label={t('review.meals.ticked')}
                  />
                  <span>
                    {meal ? meal.name : t('review.meals.unknownMeal')}
                  </span>
                  {number !== null ? (
                    <span className="text-muted-foreground">
                      · {t('review.meals.option', { number })}
                    </span>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}

      <dl className="space-y-0.5 border-t pt-2 text-sm">
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-muted-foreground">{t('review.meals.eaten')}:</dt>
          <dd>
            <MacroLine macros={day.eaten} />
          </dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-muted-foreground">
            {t(
              day.targetSource === 'plan'
                ? 'review.meals.planTarget'
                : 'review.meals.target',
            )}
            :
          </dt>
          <dd>
            {day.target ? (
              <MacroLine macros={day.target} />
            ) : (
              t('review.meals.noTarget')
            )}
          </dd>
        </div>
        {day.target ? (
          <DiffLine
            diff={diffMacros(day.eaten, day.target)}
            className="block text-muted-foreground"
          />
        ) : null}
      </dl>
    </section>
  )
}
