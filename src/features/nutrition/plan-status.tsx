import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'

import { DAY_TYPE_KEYS } from './day-types'

const STATUS_KEYS = {
  draft: 'nutrition.status.draft',
  active: 'nutrition.status.active',
  archived: 'nutrition.status.archived',
} as const

const STATUS_VARIANTS = {
  draft: 'outline',
  active: 'default',
  archived: 'secondary',
} as const

/** A meal plan's status: draft, active or archived. */
export function PlanStatusBadge({ status }: { status: string }) {
  const { t } = useTranslation()
  if (!Object.hasOwn(STATUS_KEYS, status)) return null
  const known = status as keyof typeof STATUS_KEYS
  return <Badge variant={STATUS_VARIANTS[known]}>{t(STATUS_KEYS[known])}</Badge>
}

/** The days a meal applies to; nothing for "every day" (the usual case). */
export function DayTypeBadge({ dayType }: { dayType: string }) {
  const { t } = useTranslation()
  if (dayType !== 'training' && dayType !== 'rest') return null
  return <Badge variant="secondary">{t(DAY_TYPE_KEYS[dayType])}</Badge>
}
