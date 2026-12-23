import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatGrams } from '@/features/nutrition/format'
import { itemGrams } from '@/features/nutrition/macros'

import { useItemAmount } from './meal-text'
import type { AthleteItem, AthleteSwap } from './meals-api'
import { formatUnitCount, swapAmount } from './swap-amount'

const GROUPS = ['carbs', 'protein', 'fat'] as const

/**
 * The trainer's swaps from one food of an option (D10, spec "Swaps"): the
 * target food, its amount for this item (a range for factor_max), the units
 * when the target food has one, the nutrient group and the note. Display
 * only: nothing is logged.
 */
export function SwapsDialog({
  item,
  swaps,
  onClose,
}: {
  item: AthleteItem | null
  /** The plan trainer's swaps, or undefined when they are not cached. */
  swaps: readonly AthleteSwap[] | undefined
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const amount = useItemAmount()
  const g = (value: number) => formatGrams(value, i18n.language)
  const u = (value: number) => formatUnitCount(value, i18n.language)
  const range = (
    min: number,
    max: number | null,
    format: (value: number) => string,
  ) =>
    max === null
      ? format(min)
      : t('meals.swaps.range', { min: format(min), max: format(max) })

  const fromFood = item
    ? (swaps ?? [])
        .filter((swap) => swap.from_food_id === item.food_id)
        .sort((a, b) => a.to_food.name.localeCompare(b.to_food.name))
    : []

  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[85dvh] overflow-y-auto"
      >
        {item ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {t('meals.swaps.title', { food: item.food.name })}
              </DialogTitle>
              <DialogDescription>
                {t('meals.swaps.description', { amount: amount(item) })}
              </DialogDescription>
            </DialogHeader>
            {swaps === undefined ? (
              <p className="text-muted-foreground">
                {t('meals.swaps.unavailable')}
              </p>
            ) : fromFood.length === 0 ? (
              <p className="text-muted-foreground">{t('meals.swaps.none')}</p>
            ) : (
              <ul className="space-y-2">
                {fromFood.map((swap) => {
                  const result = swapAmount(itemGrams(item), {
                    factor: swap.factor,
                    factor_max: swap.factor_max,
                    unit_grams: swap.to_food.unit_grams,
                  })
                  const grams = range(result.gramsMin, result.gramsMax, g)
                  const group = GROUPS.find(
                    (code) => code === swap.nutrient_group,
                  )
                  return (
                    <li
                      key={swap.id}
                      className="space-y-1 rounded-lg border bg-card p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0 font-medium break-words">
                          {swap.to_food.name}
                        </span>
                        {group ? (
                          <Badge variant="secondary">
                            {t(`meals.swaps.group.${group}`)}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-base">
                        {result.unitsMin !== null
                          ? t('meals.swaps.units', {
                              units: range(result.unitsMin, result.unitsMax, u),
                              unit: swap.to_food.unit_name ?? '',
                              grams,
                            })
                          : t('meals.swaps.grams', { grams })}
                      </p>
                      {swap.note ? (
                        <p className="text-sm whitespace-pre-wrap text-muted-foreground">
                          {swap.note}
                        </p>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            )}
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline" className="h-11 text-base">
                  {t('meals.swaps.close')}
                </Button>
              </DialogClose>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
