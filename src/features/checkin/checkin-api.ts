import { queryOptions } from '@tanstack/react-query'

import { supabase } from '@/lib/supabase'

import type { CheckinAnswers } from './checkin-answers'
import type { MeasurementValues } from './measurements'

// The Check-in tab's reads (wave 2 shared design): every check-in and
// every measurement of the athlete, and his athlete_profiles row (sex and
// height for the body-fat estimate). Their keys start with 'athlete' and
// his user id, so they are persisted for offline use, offlineFirst and
// never garbage-collected (lib/query-client.ts). Writes go through the
// outbox, never through here. A check-in a week or a measurement a day
// stays far below PostgREST's 1000-row page for decades.

export const checkinKeys = {
  checkins: (userId: string) => ['athlete', userId, 'checkins'] as const,
  measurements: (userId: string) =>
    ['athlete', userId, 'measurements'] as const,
  profile: (userId: string) => ['athlete', userId, 'profile'] as const,
}

export type CheckinRow = CheckinAnswers & {
  athlete_id: string
  week_starts_on: string
}

export type MeasurementRowData = MeasurementValues & {
  athlete_id: string
  measured_on: string
}

export type AthleteProfile = {
  sex: string | null
  height_cm: number | null
}

const CHECKIN_COLUMNS =
  'athlete_id, week_starts_on, training_adherence, recovery, can_progress, energy, motivation, training_notes, diet_adherence, satiety, diet_satisfaction, diet_notes, diet_missed_reason, sleep_quality, message_to_trainer'

const MEASUREMENT_COLUMNS =
  'athlete_id, measured_on, chest_cm, biceps_left_cm, biceps_right_cm, upper_abdomen_cm, navel_cm, hip_cm, glute_cm, quad_left_cm, quad_right_cm, calf_left_cm, calf_right_cm, neck_cm'

export async function fetchCheckins(userId: string): Promise<CheckinRow[]> {
  const { data, error } = await supabase
    .from('weekly_checkins')
    .select(CHECKIN_COLUMNS)
    .eq('athlete_id', userId)
    .order('week_starts_on', { ascending: false })
  if (error) throw new Error(`checkins: ${error.code}`)
  return data
}

export async function fetchMeasurements(
  userId: string,
): Promise<MeasurementRowData[]> {
  const { data, error } = await supabase
    .from('body_measurements')
    .select(MEASUREMENT_COLUMNS)
    .eq('athlete_id', userId)
    .order('measured_on', { ascending: false })
  if (error) throw new Error(`measurements: ${error.code}`)
  return data
}

/** His row, or null while his trainer hasn't created it. */
export async function fetchProfile(
  userId: string,
): Promise<AthleteProfile | null> {
  const { data, error } = await supabase
    .from('athlete_profiles')
    .select('sex, height_cm')
    .eq('athlete_id', userId)
    .maybeSingle()
  if (error) throw new Error(`profile: ${error.code}`)
  return data
}

export const checkinsQuery = (userId: string) =>
  queryOptions({
    queryKey: checkinKeys.checkins(userId),
    queryFn: () => fetchCheckins(userId),
    enabled: userId !== '',
  })

export const measurementsQuery = (userId: string) =>
  queryOptions({
    queryKey: checkinKeys.measurements(userId),
    queryFn: () => fetchMeasurements(userId),
    enabled: userId !== '',
  })

export const profileQuery = (userId: string) =>
  queryOptions({
    queryKey: checkinKeys.profile(userId),
    queryFn: () => fetchProfile(userId),
    enabled: userId !== '',
  })
