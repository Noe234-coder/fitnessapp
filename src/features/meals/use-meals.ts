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
  currentOverride,
  effectiveDayType,
  memoryKey,
  writeOverride,
  type DayType,
} from './day-type'
import { logsForDate } from './day-logs'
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

/** The switches made while the app is open (memory, then localStorage). */
const overrideMemory = new Map<string, DayType | null>()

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
  // Bumped after a switch, so the override is read again.
  const [, setVersion] = useState(0)
  const storage = deviceStorage()
  const override = currentOverride(overrideMemory, storage, userId, date)
  return {
    auto,
    dayType: effectiveDayType(auto, override),
    overridden: override !== null && override !== auto,
    setDayType(next: DayType) {
      const value = next === auto ? null : next
      // Kept in memory first: the switch works even without storage.
      overrideMemory.set(memoryKey(userId, date), value)
      if (storage) {
        writeOverride(storage, userId, date, value, localDateString(new Date()))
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
  // A date older than the kept window has its own query (online only).
  const older = logsForDate(logs.data, undefined, date).needsDayQuery
  const logsOn = useQuery(mealLogsOnQuery(userId, date, older))
  const { rows } = logsForDate(logs.data, logsOn.data, date)
  const ticks: MealLogRow[] = overlayMealLogs(rows ?? [], entries).filter(
    (row) => row.logged_on === date && row.athlete_id === userId,
  )
  /** False while the ticks of `date` are unknown (not loaded, offline). */
  const logsLoaded = rows !== null
  return { userId, plans, swaps, targets, ticks, logsLoaded }
}
