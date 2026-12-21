import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { useOutboxEntries } from '@/features/sync/use-outbox'
import {
  useBlockLogs,
  usePlan,
  useUserId,
} from '@/features/training/use-training'
import { localDateString } from '@/features/training/weeks'

import {
  autoDayType,
  effectiveDayType,
  readOverride,
  writeOverride,
  type DayType,
} from './day-type'
import { overlayMealLogs, type MealLogRow } from './meal-logs-cache'
import {
  mealLogsOnQuery,
  mealLogsQuery,
  mealPlansQuery,
  swapsQuery,
  targetsQuery,
} from './meals-api'

function deviceStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/**
 * The day type of `date`: from his sessions that day (step 8's cached
 * sessions, pending ones included; a date outside the cached blocks has
 * none, so it is a rest day), unless he switched it on this phone.
 */
export function useDayType(date: string) {
  const userId = useUserId()
  const blocks = usePlan().data?.blocks ?? []
  const logs = useBlockLogs(blocks)
  const sessions = [...logs.byBlock.values()].flatMap((data) => data.sessions)
  const auto = autoDayType(sessions, date)
  // Bumped after a write, so the stored override is read again.
  const [, setVersion] = useState(0)
  const storage = deviceStorage()
  const override = storage ? readOverride(storage, userId, date) : null
  return {
    auto,
    dayType: effectiveDayType(auto, override),
    overridden: override !== null && override !== auto,
    setDayType(next: DayType) {
      if (storage) {
        writeOverride(
          storage,
          userId,
          date,
          next === auto ? null : next,
          localDateString(new Date()),
        )
      }
      setVersion((version) => version + 1)
    },
  }
}

/** Everything the meals screen reads, from the cache first. */
export function useMealsData(date: string) {
  const userId = useUserId()
  const entries = useOutboxEntries()
  const plans = useQuery(mealPlansQuery(userId))
  const swaps = useQuery(swapsQuery(userId))
  const targets = useQuery(targetsQuery(userId))
  const logs = useQuery(mealLogsQuery(userId))
  const since = logs.data?.since ?? null
  // A date older than the kept window has its own query (online only).
  const older = since !== null && date < since
  const logsOn = useQuery(mealLogsOnQuery(userId, date, older))
  const rows = (older ? logsOn.data?.rows : logs.data?.rows) ?? []
  const ticks: MealLogRow[] = overlayMealLogs(rows, entries).filter(
    (row) => row.logged_on === date && row.athlete_id === userId,
  )
  return { userId, plans, swaps, targets, ticks }
}
