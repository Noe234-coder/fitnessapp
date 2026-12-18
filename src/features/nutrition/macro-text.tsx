import { useTranslation } from 'react-i18next'

import { formatGrams, formatKcal, formatSigned } from './format'
import { kcal, type Macros } from './macros'

/** "P 25,8 g · H 47,8 g · G 17 g · 456 kcal", rounded for display only. */
export function MacroLine({
  macros,
  className,
}: {
  macros: Macros
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const g = (value: number) => formatGrams(value, i18n.language)
  return (
    <span className={className}>
      {t('nutrition.macroLine', {
        protein: g(macros.protein),
        carbs: g(macros.carbs),
        fat: g(macros.fat),
        kcal: formatKcal(kcal(macros), i18n.language),
      })}
    </span>
  )
}

/** A difference per macro, signed: "P +0 · H −4 · G +1 · −12 kcal". */
export function DiffLine({
  diff,
  className,
}: {
  diff: Macros
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const s = (value: number, digits?: number) =>
    formatSigned(value, i18n.language, digits)
  return (
    <span className={className}>
      {t('nutrition.diffLine', {
        protein: s(diff.protein),
        carbs: s(diff.carbs),
        fat: s(diff.fat),
        kcal: s(kcal(diff), 0),
      })}
    </span>
  )
}
