/** The days a meal applies to (meals.day_type). */
export const DAY_TYPES = ['all', 'training', 'rest'] as const
export type DayType = (typeof DAY_TYPES)[number]

/** The i18n key of each day type's name. */
export const DAY_TYPE_KEYS = {
  all: 'nutrition.dayTypes.all',
  training: 'nutrition.dayTypes.training',
  rest: 'nutrition.dayTypes.rest',
} as const satisfies Record<DayType, string>

export function isDayType(value: string): value is DayType {
  return (DAY_TYPES as readonly string[]).includes(value)
}
