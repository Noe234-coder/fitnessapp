import { ArrowLeftRightIcon, CheckIcon, ChevronDownIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { MacroLine } from '@/features/nutrition/macro-text'
import { optionMacros } from '@/features/nutrition/macros'
import { cn } from '@/lib/utils'

import { optionEaten } from './meal-day'
import type { MealLogRow } from './meal-logs-cache'
import type { AthleteItem, AthleteMeal, AthleteOption } from './meals-api'
import { useItemAmount, useOptionTitle } from './meal-text'

/**
 * One meal of the day (spec "Each meal", "Ticking"): the check button, its
 * notes and its options. The chosen option (or option 1) starts open, the
 * others collapsed, so the list fits a phone. Tapping a food opens its
 * swaps. Read-only on a future day.
 */
export function MealCard({
  meal,
  tick,
  readOnly,
  hasSwaps,
  onTick,
  onUntick,
  onChoose,
  onFood,
}: {
  meal: AthleteMeal
  tick: MealLogRow | null
  readOnly: boolean
  hasSwaps: (foodId: string) => boolean
  onTick: () => void
  onUntick: () => void
  onChoose: (optionId: string) => void
  onFood: (item: AthleteItem) => void
}) {
  const { t } = useTranslation()
  const ticked = tick !== null
  const eaten = optionEaten(meal, tick?.meal_option_id ?? null)
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set(eaten ? [eaten.id] : []),
  )
  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <li className="rounded-xl border bg-card">
      <div className="flex items-start gap-3 p-3">
        {readOnly ? null : (
          <button
            type="button"
            aria-pressed={ticked}
            aria-label={t('meals.meal.tick', { name: meal.name })}
            className={cn(
              'flex size-11 shrink-0 items-center justify-center rounded-full border-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
              ticked
                ? 'border-highlight-foreground bg-primary text-primary-foreground'
                : 'border-input bg-field',
            )}
            onClick={ticked ? onUntick : onTick}
          >
            {ticked ? <CheckIcon className="size-6" aria-hidden /> : null}
          </button>
        )}
        <div className="min-w-0 flex-1 space-y-1 pt-1.5">
          <h2 className="text-lg leading-tight font-semibold break-words">
            {meal.name}
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {readOnly ? null : (
              <Badge variant={ticked ? 'default' : 'outline'}>
                {ticked ? t('meals.meal.eaten') : t('meals.meal.notEaten')}
              </Badge>
            )}
            {meal.day_type === 'training' ? (
              <Badge variant="secondary">{t('meals.meal.onlyTraining')}</Badge>
            ) : null}
            {meal.day_type === 'rest' ? (
              <Badge variant="secondary">{t('meals.meal.onlyRest')}</Badge>
            ) : null}
          </div>
          {meal.notes ? (
            <p className="text-sm whitespace-pre-wrap text-muted-foreground">
              {meal.notes}
            </p>
          ) : null}
        </div>
      </div>
      {meal.meal_options.length > 0 ? (
        <ul className="space-y-2 px-3 pb-3">
          {meal.meal_options.map((option) => (
            <OptionBlock
              key={option.id}
              meal={meal}
              option={option}
              open={open.has(option.id)}
              chosen={ticked && eaten?.id === option.id}
              canChoose={!readOnly && meal.meal_options.length > 1}
              hasSwaps={hasSwaps}
              onToggle={() => toggle(option.id)}
              onChoose={() => onChoose(option.id)}
              onFood={onFood}
            />
          ))}
        </ul>
      ) : null}
    </li>
  )
}

function OptionBlock({
  meal,
  option,
  open,
  chosen,
  canChoose,
  hasSwaps,
  onToggle,
  onChoose,
  onFood,
}: {
  meal: AthleteMeal
  option: AthleteOption
  open: boolean
  chosen: boolean
  canChoose: boolean
  hasSwaps: (foodId: string) => boolean
  onToggle: () => void
  onChoose: () => void
  onFood: (item: AthleteItem) => void
}) {
  const { t } = useTranslation()
  const amount = useItemAmount()
  const title = useOptionTitle()(meal, option)

  return (
    <li
      className={cn(
        'rounded-lg border bg-card',
        chosen && 'border-highlight-foreground',
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={onToggle}
      >
        <span className="min-w-0 flex-1">
          <span className="block font-medium break-words">{title}</span>
          <MacroLine
            macros={optionMacros(option.meal_option_items)}
            className="block text-xs text-muted-foreground"
          />
        </span>
        {chosen ? (
          <CheckIcon
            className="size-5 text-highlight-foreground"
            aria-label={t('meals.meal.chosen')}
          />
        ) : null}
        <ChevronDownIcon
          aria-hidden
          className={cn('size-5 transition-transform', open && 'rotate-180')}
        />
      </button>
      {open ? (
        <div className="space-y-2 border-t px-3 py-2">
          {option.notes ? (
            <p className="text-sm whitespace-pre-wrap text-muted-foreground">
              {option.notes}
            </p>
          ) : null}
          {option.meal_option_items.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t('meals.meal.noItems')}
            </p>
          ) : (
            <ul>
              {option.meal_option_items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center gap-3 rounded-md py-1 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                    onClick={() => onFood(item)}
                  >
                    <span className="min-w-0 flex-1 break-words">
                      {item.food.name}
                    </span>
                    <span className="shrink-0 text-sm text-muted-foreground">
                      {amount(item)}
                    </span>
                    <span className="sr-only">{t('meals.meal.foodSwaps')}</span>
                    {hasSwaps(item.food_id) ? (
                      <ArrowLeftRightIcon
                        aria-hidden
                        className="size-4 shrink-0 text-muted-foreground"
                      />
                    ) : (
                      <span className="size-4 shrink-0" aria-hidden />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {canChoose && !chosen ? (
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full text-base"
              onClick={onChoose}
            >
              {t('meals.meal.choose')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}
