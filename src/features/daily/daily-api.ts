import { queryOptions } from '@tanstack/react-query'

import { readAll } from '@/features/training/training-api'
import { supabase } from '@/lib/supabase'

import type { DailyRow } from './daily-cache'

// The Diario screen's read (spec "Data cached"): all his daily_metrics rows
// (~365 a year), under his 'athlete' key so they are persisted for offline
// use (lib/query-client.ts). Writes go through the outbox.

export const dailyKeys = {
  metrics: (userId: string) => ['athlete', userId, 'daily-metrics'] as const,
}

export async function fetchDailyMetrics(userId: string): Promise<DailyRow[]> {
  return readAll<DailyRow>((from, to) =>
    supabase
      .from('daily_metrics')
      .select(
        'athlete_id, recorded_on, fasted_weight_kg, steps, sleep_minutes, stress',
      )
      .eq('athlete_id', userId)
      .order('id')
      .range(from, to),
  )
}

export const dailyMetricsQuery = (userId: string) =>
  queryOptions({
    queryKey: dailyKeys.metrics(userId),
    queryFn: () => fetchDailyMetrics(userId),
    enabled: userId !== '',
  })
