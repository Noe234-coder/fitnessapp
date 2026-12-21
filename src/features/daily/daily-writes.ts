import { standaloneChange, type OutboxChange } from '@/lib/offline/outbox-rules'

import type { DailyFields } from './daily-cache'

/**
 * A change of one day's metrics (spec "Today's card", D12): an upsert on
 * (athlete_id, recorded_on) with only the changed fields; a cleared field
 * is null. Never a delete: a row whose fields are all null is kept, so a
 * value set on another device that this phone hasn't seen is never wiped.
 */
export function metricsChange(target: {
  userId: string
  /** The day, local YYYY-MM-DD. */
  date: string
  fields: DailyFields
}): OutboxChange {
  return standaloneChange({
    userId: target.userId,
    table: 'daily_metrics',
    key: { athlete_id: target.userId, recorded_on: target.date },
    op: 'upsert',
    patch: { ...target.fields },
    context: { kind: 'daily', date: target.date },
  })
}
