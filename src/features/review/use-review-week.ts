import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'

import {
  mondayOf,
  parseMondayParam,
  toLocalDate,
} from '@/features/training/weeks'

/**
 * The week the Entreno, Diario and Comidas tabs show: the Monday of the
 * `?on=` date, this week by default. Moving keeps the other parameters
 * (the tab).
 */
export function useReviewWeek(): {
  monday: string
  todayMonday: string
  goTo: (monday: string) => void
} {
  const [params, setParams] = useSearchParams()
  const todayMonday = mondayOf(new Date())
  const monday = parseMondayParam(params.get('on')) ?? todayMonday
  const goTo = (next: string) =>
    setParams(
      (current) => {
        const updated = new URLSearchParams(current)
        if (next === todayMonday) updated.delete('on')
        else updated.set('on', next)
        return updated
      },
      { replace: true },
    )
  return { monday, todayMonday, goTo }
}

/** A local date formatter for the review tabs ("12 dic"). */
export function useShortDate(): (date: string) => string {
  const { i18n } = useTranslation()
  const format = new Intl.DateTimeFormat(i18n.language, {
    day: 'numeric',
    month: 'short',
  })
  return (date) => format.format(toLocalDate(date))
}
