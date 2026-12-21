import { addDays } from '@/features/training/weeks'

// The day type of the meals screen (spec "Day type", Noé's decision: auto +
// switch). A date is a training day when the athlete has a session
// performed on it, otherwise a rest day. The switch at the top flips it for
// that date; the choice stays on this device only (localStorage, per user
// and date, never synced) and is dropped after 60 days.

export type DayType = 'training' | 'rest'

/** How long a switched day type is kept on the device, in days. */
export const OVERRIDE_DAYS = 60

export type OverrideStorage = Pick<
  Storage,
  'getItem' | 'setItem' | 'removeItem'
>

export function autoDayType(
  sessions: readonly { performed_on: string }[],
  date: string,
): DayType {
  return sessions.some((session) => session.performed_on === date)
    ? 'training'
    : 'rest'
}

export function effectiveDayType(
  auto: DayType,
  override: DayType | null,
): DayType {
  return override ?? auto
}

export function overrideKey(userId: string): string {
  return `fitnessapp.mealDayType.${userId}`
}

function isDayType(value: unknown): value is DayType {
  return value === 'training' || value === 'rest'
}

function readAll(
  storage: OverrideStorage,
  userId: string,
): Record<string, DayType> {
  try {
    const parsed: unknown = JSON.parse(
      storage.getItem(overrideKey(userId)) ?? '{}',
    )
    if (typeof parsed !== 'object' || parsed === null) return {}
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, DayType] =>
        isDayType(entry[1]),
      ),
    )
  } catch {
    return {}
  }
}

/** The day type switched for `date`, or null when it follows the sessions. */
export function readOverride(
  storage: OverrideStorage,
  userId: string,
  date: string,
): DayType | null {
  return readAll(storage, userId)[date] ?? null
}

/**
 * Stores (or, with null, removes) the switched day type of `date`, and
 * drops the entries older than 60 days before `today`. Storage errors
 * (private mode, quota) are ignored: the in-memory copy (currentOverride)
 * keeps the switch while the app is open.
 */
export function writeOverride(
  storage: OverrideStorage,
  userId: string,
  date: string,
  value: DayType | null,
  today: string,
): void {
  const oldest = addDays(today, -OVERRIDE_DAYS)
  const kept = Object.entries(readAll(storage, userId)).filter(
    ([day]) => day >= oldest && day !== date,
  )
  if (value !== null) kept.push([date, value])
  try {
    if (kept.length === 0) storage.removeItem(overrideKey(userId))
    else
      storage.setItem(
        overrideKey(userId),
        JSON.stringify(Object.fromEntries(kept)),
      )
  } catch {
    // Not kept: nothing else depends on it.
  }
}

/** The in-memory switches: `memoryKey` → the day type, or null for auto. */
export type OverrideMemory = ReadonlyMap<string, DayType | null>

export function memoryKey(userId: string, date: string): string {
  return `${userId}|${date}`
}

/**
 * The switched day type of `date`: the in-memory value when the switch was
 * used while the app is open (null meaning back to auto), else the stored
 * one. Works without storage (null) or with a storage that throws.
 */
export function currentOverride(
  memory: OverrideMemory,
  storage: OverrideStorage | null,
  userId: string,
  date: string,
): DayType | null {
  const key = memoryKey(userId, date)
  if (memory.has(key)) return memory.get(key) ?? null
  return storage ? readOverride(storage, userId, date) : null
}
