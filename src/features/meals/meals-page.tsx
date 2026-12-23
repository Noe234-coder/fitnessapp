import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { FormError } from '@/features/auth/form-fields'
import { NoConnectionScreen } from '@/features/auth/screens'
import { MacroLine } from '@/features/nutrition/macro-text'
import { optionMacros } from '@/features/nutrition/macros'
import { outbox } from '@/features/sync/sync'
import { queryView } from '@/features/training/query-view'
import { addDays, toLocalDate } from '@/features/training/weeks'

import { parseDateParam } from './date-param'
import type { DayType } from './day-type'
import { DayTotalsCard } from './day-totals-card'
import { MealCard } from './meal-card'
import { useOptionTitle } from './meal-text'
import {
  dayTarget,
  eatenMacros,
  optionEaten,
  otherPlanTicks,
  shownMeals,
} from './meal-day'
import { tickChange, untickChange } from './meal-writes'
import type { AthleteItem, AthleteMealPlan } from './meals-api'
import { SwapsDialog } from './swaps-dialog'
import { useDayType, useMealsData } from './use-meals'
import { useToday } from './use-today'

const DAY_TYPES: readonly DayType[] = ['training', 'rest']

/**
 * The athlete's meals of one day (spec "Comidas"): the day type (from his
 * sessions, or switched on this phone), the day's totals against its
 * target, the active plan's meals with their options to tick, and the
 * ticks of older plans. Everything comes from the cache and every tick goes
 * through the outbox, so it works offline. Future days are read-only.
 */
export function MealsPage() {
  const { t, i18n } = useTranslation()
  const [params, setParams] = useSearchParams()
  const today = useToday()
  const date = parseDateParam(params.get('on')) ?? today
  const future = date > today
  const { userId, plans, swaps, targets, ticks, logsLoaded } =
    useMealsData(date)
  // No ticks on a future day, nor while that day's ticks are unknown (an
  // older date offline): a tick could overwrite the option on the server.
  const readOnly = future || !logsLoaded
  const dayType = useDayType(date)
  const optionTitle = useOptionTitle()
  const [swapItem, setSwapItem] = useState<AthleteItem | null>(null)

  const goTo = (next: string) =>
    setParams(next === today ? {} : { on: next }, { replace: true })

  const view = queryView(plans)
  if (view === 'offline') {
    return <NoConnectionScreen onRetry={() => plans.refetch()} />
  }

  const allPlans = plans.data ?? []
  const active = allPlans.find((plan) => plan.status === 'active') ?? null
  const tickOf = (mealId: string) =>
    ticks.find((tick) => tick.meal_id === mealId) ?? null
  const others = otherPlanTicks(allPlans, active?.id ?? null, ticks)
  const planSwaps = active
    ? swaps.data?.filter((swap) => swap.trainer_id === active.trainer_id)
    : undefined

  function tick(mealId: string, optionId: string | null) {
    void outbox.enqueue(tickChange({ userId, mealId, date, optionId }))
  }
  function untick(mealId: string) {
    void outbox.enqueue(untickChange({ userId, mealId, date }))
  }

  const dateLabel = new Intl.DateTimeFormat(i18n.language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(toLocalDate(date))

  let content
  if (view === 'loading') {
    content = (
      <p role="status" className="text-sm text-muted-foreground">
        {t('auth.loading')}
      </p>
    )
  } else if (view === 'error') {
    content = (
      <div className="space-y-3">
        <FormError>{t('meals.loadError')}</FormError>
        <Button
          variant="outline"
          size="lg"
          className="h-11 w-full text-base"
          onClick={() => void plans.refetch()}
        >
          {t('sync.retry')}
        </Button>
      </div>
    )
  } else {
    const eaten = eatenMacros([
      ...(active?.meals ?? [])
        .filter((meal) => tickOf(meal.id) !== null)
        .map((meal) => ({
          meal,
          optionId: tickOf(meal.id)?.meal_option_id ?? null,
        })),
      ...others.map(({ meal, tick: row }) => ({
        meal,
        optionId: row.meal_option_id,
      })),
    ])
    const notes = (
      <>
        {future ? (
          <p className="text-sm text-muted-foreground">{t('meals.future')}</p>
        ) : null}
        {!future && !logsLoaded ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t('meals.logsNotLoaded')}
          </p>
        ) : null}
      </>
    )
    if (!active) {
      // Older-plan ticks still count: eaten only, there is no plan target.
      content = (
        <>
          <p className="text-muted-foreground">{t('meals.noPlan')}</p>
          {others.length > 0 ? (
            <DayTotalsCard
              eaten={eaten}
              target={null}
              dayType={dayType.dayType}
            />
          ) : null}
          {notes}
        </>
      )
    } else {
      const meals = shownMeals(active, dayType.dayType, ticks)
      const target = dayTarget(
        targets.data ?? [],
        active.meals,
        dayType.dayType,
        date,
      )
      content = (
        <>
          <DayTotalsCard
            eaten={eaten}
            target={target}
            dayType={dayType.dayType}
          />
          {active.guidelines ? (
            <GuidelinesButton guidelines={active.guidelines} />
          ) : null}
          {notes}
          {active.meals.length === 0 ? (
            <p className="text-muted-foreground">{t('meals.noMeals')}</p>
          ) : meals.length === 0 ? (
            <p className="text-muted-foreground">{t('meals.noMealsForDay')}</p>
          ) : (
            <ul className="space-y-3">
              {meals.map((meal) => (
                <MealCard
                  // A new key per date: each day opens on its own chosen option.
                  key={`${date}:${meal.id}`}
                  meal={meal}
                  tick={tickOf(meal.id)}
                  readOnly={readOnly}
                  hasSwaps={(foodId) =>
                    planSwaps?.some((swap) => swap.from_food_id === foodId) ??
                    false
                  }
                  onTick={() => tick(meal.id, meal.meal_options[0]?.id ?? null)}
                  onUntick={() => untick(meal.id)}
                  onChoose={(optionId) => tick(meal.id, optionId)}
                  onFood={setSwapItem}
                />
              ))}
            </ul>
          )}
        </>
      )
    }
  }

  return (
    <main className="flex flex-1 flex-col gap-5 py-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">
          {t('meals.title')}
        </h1>
        {active ? <p className="text-muted-foreground">{active.name}</p> : null}
      </div>

      <div className="flex items-center justify-between gap-2 rounded-lg border bg-card p-1">
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t('meals.previousDay')}
          onClick={() => goTo(addDays(date, -1))}
        >
          <ChevronLeftIcon className="size-5" aria-hidden />
        </Button>
        <div className="min-w-0 text-center" aria-live="polite">
          <p className="font-semibold first-letter:uppercase">{dateLabel}</p>
          {date === today ? (
            <p className="text-sm text-muted-foreground">{t('meals.today')}</p>
          ) : null}
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t('meals.nextDay')}
          onClick={() => goTo(addDays(date, 1))}
        >
          <ChevronRightIcon className="size-5" aria-hidden />
        </Button>
      </div>
      {date !== today ? (
        <Button
          variant="link"
          className="-mt-3 h-11 self-center text-base"
          onClick={() => goTo(today)}
        >
          {t('meals.goToToday')}
        </Button>
      ) : null}

      <div className="space-y-1">
        <div
          role="group"
          aria-label={t('meals.dayType.label')}
          className="grid grid-cols-2 gap-1 rounded-lg border bg-card p-1"
        >
          {DAY_TYPES.map((value) => (
            <Button
              key={value}
              type="button"
              variant={dayType.dayType === value ? 'default' : 'ghost'}
              aria-pressed={dayType.dayType === value}
              className="h-11 text-base"
              onClick={() => dayType.setDayType(value)}
            >
              {t(`meals.dayType.${value}`)}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {dayType.overridden
            ? t('meals.dayType.manual')
            : t('meals.dayType.auto')}
        </p>
      </div>

      {content}

      {others.length > 0 ? (
        <OtherTicks
          others={others}
          readOnly={readOnly}
          optionTitle={optionTitle}
          onUntick={untick}
        />
      ) : null}

      <SwapsDialog
        item={swapItem}
        swaps={planSwaps}
        onClose={() => setSwapItem(null)}
      />
    </main>
  )
}

function GuidelinesButton({ guidelines }: { guidelines: string }) {
  const { t } = useTranslation()
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" className="h-11 self-start text-base">
          {t('meals.guidelines.button')}
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t('meals.guidelines.title')}</DialogTitle>
        </DialogHeader>
        <p className="max-h-[60dvh] overflow-y-auto text-base whitespace-pre-wrap">
          {guidelines}
        </p>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" className="h-11 text-base">
              {t('meals.guidelines.close')}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function OtherTicks({
  others,
  readOnly,
  optionTitle,
  onUntick,
}: {
  others: ReturnType<typeof otherPlanTicks<AthleteMealPlan>>
  readOnly: boolean
  optionTitle: ReturnType<typeof useOptionTitle>
  onUntick: (mealId: string) => void
}) {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="other-ticks-title" className="space-y-2">
      <h2 id="other-ticks-title" className="text-lg font-semibold">
        {t('meals.other.title')}
      </h2>
      <p className="text-sm text-muted-foreground">
        {t('meals.other.description')}
      </p>
      <ul className="space-y-2">
        {others.map(({ plan, meal, tick }) => {
          const option = optionEaten(meal, tick.meal_option_id)
          return (
            <li
              key={meal.id}
              className="flex items-start gap-3 rounded-xl border bg-card p-3"
            >
              {readOnly ? null : (
                <button
                  type="button"
                  aria-pressed
                  aria-label={t('meals.other.untick', { name: meal.name })}
                  className="flex size-11 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-primary text-primary-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  onClick={() => onUntick(meal.id)}
                >
                  <CheckIcon className="size-6" aria-hidden />
                </button>
              )}
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="font-medium break-words">{meal.name}</p>
                <p className="text-xs text-muted-foreground">{plan.name}</p>
                {option ? (
                  <>
                    <p className="text-sm">{optionTitle(meal, option)}</p>
                    <MacroLine
                      macros={optionMacros(option.meal_option_items)}
                      className="block text-xs text-muted-foreground"
                    />
                  </>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
