import { useQuery } from '@tanstack/react-query'

import { useOutboxEntries } from '@/features/sync/use-outbox'
import { useUserId } from '@/features/training/use-training'
import { applyOverlay } from '@/lib/offline/outbox-rules'

import {
  checkinsQuery,
  measurementsQuery,
  profileQuery,
  type CheckinRow,
  type MeasurementRowData,
} from './checkin-api'

/**
 * His check-ins with the pending outbox entries applied. Before the first
 * load (offline), the pending entries alone: the forms stay usable, and
 * their writes are safe without the server rows (answered or changed
 * fields only).
 */
export function useCheckins() {
  const query = useQuery(checkinsQuery(useUserId()))
  const entries = useOutboxEntries()
  const rows: CheckinRow[] = applyOverlay(
    query.data ?? [],
    entries,
    'weekly_checkins',
  )
  return { query, rows }
}

/** His measurements with the pending outbox entries applied. */
export function useMeasurements() {
  const query = useQuery(measurementsQuery(useUserId()))
  const entries = useOutboxEntries()
  const rows: MeasurementRowData[] = applyOverlay(
    query.data ?? [],
    entries,
    'body_measurements',
  )
  return { query, rows }
}

/** His athlete_profiles row (sex, height), null when there is none. */
export function useAthleteProfile() {
  return useQuery(profileQuery(useUserId()))
}

/**
 * Loads the Check-in tab's three queries from either of its screens, so
 * both are on the phone (persisted) before he needs the other one offline.
 */
export function useCheckinTabQueries(): void {
  const userId = useUserId()
  useQuery(checkinsQuery(userId))
  useQuery(measurementsQuery(userId))
  useQuery(profileQuery(userId))
}
