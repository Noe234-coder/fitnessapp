import { localDateString, toLocalDate } from '@/features/training/weeks'

/**
 * The `?on=` parameter of the meals and daily screens: a real local
 * `YYYY-MM-DD` date, or null when missing or invalid.
 */
export function parseDateParam(raw: string | null): string | null {
  if (raw === null || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null
  return localDateString(toLocalDate(raw)) === raw ? raw : null
}
