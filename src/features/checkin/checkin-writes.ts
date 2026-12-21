import {
  standaloneChange,
  type OutboxChange,
} from '@/lib/offline/outbox-rules'

import type { CheckinAnswers } from './checkin-answers'
import type { MeasurementValues } from './measurements'

// The outbox changes of the Check-in tab (D12): upserts on the natural key
// with the changed fields only (no id: the server creates it), and the
// measurement delete by natural key. Never updated_at.

/** The check-in of `week` (its Monday). */
export function checkinChange(
  userId: string,
  week: string,
  patch: Partial<CheckinAnswers>,
): OutboxChange {
  return standaloneChange({
    userId,
    table: 'weekly_checkins',
    key: { athlete_id: userId, week_starts_on: week },
    op: 'upsert',
    patch,
    context: { kind: 'checkin', weekStartsOn: week },
  })
}

/** The measurements of `date`. */
export function measurementChange(
  userId: string,
  date: string,
  patch: Partial<MeasurementValues>,
): OutboxChange {
  return standaloneChange({
    userId,
    table: 'body_measurements',
    key: { athlete_id: userId, measured_on: date },
    op: 'upsert',
    patch,
    context: { kind: 'measurements', date },
  })
}

/** "Borrar": the row of `date` goes. */
export function measurementDelete(userId: string, date: string): OutboxChange {
  return standaloneChange({
    userId,
    table: 'body_measurements',
    key: { athlete_id: userId, measured_on: date },
    op: 'delete',
    patch: {},
    context: { kind: 'measurements', date },
  })
}
