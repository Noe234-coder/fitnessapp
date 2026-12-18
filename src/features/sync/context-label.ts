import type { TFunction } from 'i18next'

import { toLocalDate } from '@/features/training/weeks'
import type { OutboxContext } from '@/lib/offline/outbox-rules'

export type ContextLabelDeps = {
  t: TFunction
  /** A training day's name from the cached plan, or null. */
  dayName(trainingDayId: string): string | null
  /** A local `YYYY-MM-DD` date as "12 dic". */
  formatDate(date: string): string
}

/**
 * What an error group is called, per kind of change: "Torso, semana 3",
 * "Comidas, 12 dic", "Diario, 12 dic", "Check-in, semana del 8 dic",
 * "Medidas, 12 dic".
 */
export function contextLabel(
  context: OutboxContext,
  deps: ContextLabelDeps,
): string {
  const { t } = deps
  switch (context.kind) {
    case 'session':
      return t('sync.context.session', {
        day: deps.dayName(context.trainingDayId) ?? t('sync.unknownDay'),
        week: context.programWeek,
      })
    case 'checkin':
      return t('sync.context.checkin', {
        date: deps.formatDate(context.weekStartsOn),
      })
    case 'meals':
    case 'daily':
    case 'measurements':
      return t(`sync.context.${context.kind}`, {
        date: deps.formatDate(context.date),
      })
  }
}

/** A local date as its day and short month, in `language`. */
export function formatShortDate(date: string, language: string): string {
  return new Intl.DateTimeFormat(language, {
    day: 'numeric',
    month: 'short',
  }).format(toLocalDate(date))
}
