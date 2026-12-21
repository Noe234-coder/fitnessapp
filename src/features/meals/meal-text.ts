import { useTranslation } from 'react-i18next'

import { formatGrams } from '@/features/nutrition/format'
import { itemGrams } from '@/features/nutrition/macros'

import type { AthleteItem, AthleteMeal, AthleteOption } from './meals-api'

/** "80 g / ml", or "2 huevo L (126 g)" for an item counted in units. */
export function useItemAmount(): (item: AthleteItem) => string {
  const { t, i18n } = useTranslation()
  const g = (value: number) => formatGrams(value, i18n.language)
  return (item) =>
    item.amount_unit === 'unit'
      ? t('meals.meal.unitAmount', {
          amount: g(item.amount),
          unit: item.food.unit_name ?? t('meals.meal.unitFallback'),
          grams: g(itemGrams(item)),
        })
      : t('meals.meal.gramAmount', { amount: g(item.amount) })
}

/** "Opción 2 · Con avena", numbered in the meal's display order. */
export function useOptionTitle(): (
  meal: AthleteMeal,
  option: AthleteOption,
) => string {
  const { t } = useTranslation()
  return (meal, option) => {
    const number = meal.meal_options.indexOf(option) + 1
    return option.label
      ? t('meals.meal.optionWithLabel', { number, label: option.label })
      : t('meals.meal.option', { number })
  }
}
