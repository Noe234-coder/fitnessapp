// Body measurements (docs/schema-v1.md §4 "body_measurements", D11): the
// twelve MEDIDAS sites in cm, one decimal (numeric(5,1)), all optional and
// > 0. The form keeps the text of the fields the athlete touched; "Guardar"
// sends the fields that changed (spec "Save").

import {
  cleanFloat,
  isThousandsGrouping,
  parseDecimal,
  roundTo,
} from '@/features/nutrition/decimal'
import { localDateString, toLocalDate } from '@/features/training/weeks'

/** The sites, in the order of his MEDIDAS sheet (plus the neck). */
export const MEASUREMENT_SITES = [
  'chest_cm',
  'biceps_left_cm',
  'biceps_right_cm',
  'upper_abdomen_cm',
  'navel_cm',
  'hip_cm',
  'glute_cm',
  'quad_left_cm',
  'quad_right_cm',
  'calf_left_cm',
  'calf_right_cm',
  'neck_cm',
] as const

export type Site = (typeof MEASUREMENT_SITES)[number]

export type MeasurementValues = Record<Site, number | null>

export const EMPTY_MEASUREMENTS: MeasurementValues = Object.fromEntries(
  MEASUREMENT_SITES.map((site) => [site, null]),
) as MeasurementValues

/** The largest value numeric(5,1) holds. */
const MAX_CM = 9999.9

export type ParsedCm = { ok: true; value: number | null } | { ok: false }

/** A typed value: blank is null; otherwise > 0, one decimal, ≤ 9999.9. */
export function parseCm(text: string, language: string): ParsedCm {
  if (text.trim() === '') return { ok: true, value: null }
  if (isThousandsGrouping(text, language)) return { ok: false }
  const parsed = parseDecimal(text)
  if (parsed === null) return { ok: false }
  const value = roundTo(parsed, 1)
  if (value <= 0 || value > MAX_CM) return { ok: false }
  return { ok: true, value }
}

/** A value as the form shows it: "85,5" in Spanish, "" for none. */
export function formatCm(value: number | null, language: string): string {
  if (value === null) return ''
  return new Intl.NumberFormat(language, {
    maximumFractionDigits: 1,
    useGrouping: false,
  }).format(value)
}

export type MeasurementPatch =
  | { ok: true; patch: Partial<MeasurementValues> }
  | { ok: false; invalid: Site[] }
  | { ok: false; empty: true }

/**
 * What "Guardar" writes for a date: the touched fields whose value differs
 * from the saved row (every filled field for a new date). Refused when a
 * field is invalid, or when no site would have a value (that is "Borrar").
 */
export function measurementPatch(
  row: MeasurementValues | null,
  edits: MeasurementEdits,
  language: string,
): MeasurementPatch {
  const invalid: Site[] = []
  const patch: Partial<MeasurementValues> = {}
  const after: MeasurementValues = { ...EMPTY_MEASUREMENTS, ...(row ?? {}) }
  for (const site of MEASUREMENT_SITES) {
    const text = edits[site]
    if (text === undefined) continue
    const parsed = parseCm(text, language)
    if (!parsed.ok) {
      invalid.push(site)
      continue
    }
    after[site] = parsed.value
    if (parsed.value !== (row?.[site] ?? null)) patch[site] = parsed.value
  }
  if (invalid.length > 0) return { ok: false, invalid }
  if (MEASUREMENT_SITES.every((site) => after[site] === null)) {
    return { ok: false, empty: true }
  }
  return { ok: true, patch }
}

/** The typed text of the fields he touched (the device draft). */
export type MeasurementEdits = Partial<Record<Site, string>>

/**
 * The edits once `saved` is in the outbox: each field saved with the text
 * saved goes; a field typed (again) while the save was being stored stays.
 * Null when nothing is left.
 */
export function remainingEdits(
  current: MeasurementEdits | null,
  saved: MeasurementEdits,
): MeasurementEdits | null {
  if (!current) return null
  const left = Object.fromEntries(
    Object.entries(current).filter(
      ([site, text]) => saved[site as Site] !== text,
    ),
  ) as MeasurementEdits
  return Object.keys(left).length > 0 ? left : null
}

export type MeasurementRow = MeasurementValues & { measured_on: string }

export type RowWithChanges<T extends MeasurementRow> = T & {
  /** Change vs the latest earlier date with that site; null if none. */
  changes: Record<Site, number | null>
}

/** The rows newest first, each site with its change vs the previous value. */
export function withChanges<T extends MeasurementRow>(
  rows: readonly T[],
): RowWithChanges<T>[] {
  const ascending = [...rows].sort((a, b) =>
    a.measured_on.localeCompare(b.measured_on),
  )
  const last: Partial<Record<Site, number>> = {}
  const result = ascending.map((row) => {
    const changes = { ...EMPTY_MEASUREMENTS }
    for (const site of MEASUREMENT_SITES) {
      const value = row[site]
      if (value === null) continue
      const previous = last[site]
      changes[site] =
        previous === undefined ? null : cleanFloat(value - previous)
      last[site] = value
    }
    return { ...row, changes }
  })
  return result.reverse()
}

/** The `?on=` parameter: a real date up to today, otherwise today. */
export function parseDateParam(raw: string | null, today: string): string {
  if (raw === null || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return today
  if (localDateString(toLocalDate(raw)) !== raw) return today
  return raw > today ? today : raw
}
