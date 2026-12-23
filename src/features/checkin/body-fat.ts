// Body fat % per measurement (docs/schema-v1.md D11): the US Navy formula,
// inch version, exactly as the body_fat_estimates view computes it
// (supabase/migrations/20261117154108_create_views.sql), so the athlete's
// screen, offline, shows the number the trainer's view will. Pinned to the
// view's numbers by body-fat.test.ts.

import { roundTo } from '@/features/nutrition/decimal'

export type BodyFatProfile = { sex: string | null; height_cm: number | null }

export type BodyFatSites = {
  navel_cm: number | null
  neck_cm: number | null
  hip_cm: number | null
}

const CM_PER_INCH = 2.54

/**
 * The estimate, rounded to 2 decimals like the view; null when an input is
 * missing (sex, height, neck, navel, and hip for women) or a logarithm's
 * argument is not positive.
 */
export function bodyFatPct(
  profile: BodyFatProfile | null,
  m: BodyFatSites,
): number | null {
  const height = profile?.height_cm ?? null
  const { navel_cm: navel, neck_cm: neck, hip_cm: hip } = m
  if (height === null || height <= 0 || navel === null || neck === null) {
    return null
  }
  const heightIn = Math.log10(height / CM_PER_INCH)
  if (profile?.sex === 'male') {
    if (navel - neck <= 0) return null
    return roundTo(
      86.01 * Math.log10((navel - neck) / CM_PER_INCH) -
        70.041 * heightIn +
        36.76,
      2,
    )
  }
  if (profile?.sex === 'female') {
    if (hip === null || navel + hip - neck <= 0) return null
    return roundTo(
      163.205 * Math.log10((navel + hip - neck) / CM_PER_INCH) -
        97.684 * heightIn -
        78.387,
      2,
    )
  }
  return null
}

/** What the trainer has not recorded yet for the estimate. */
export function profileGap(
  profile: BodyFatProfile | null,
): 'none' | 'sex' | 'height' | 'both' {
  const noSex = profile?.sex !== 'male' && profile?.sex !== 'female'
  const noHeight = profile?.height_cm == null
  if (noSex && noHeight) return 'both'
  if (noSex) return 'sex'
  return noHeight ? 'height' : 'none'
}
