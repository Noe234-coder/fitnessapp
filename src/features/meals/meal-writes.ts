import { standaloneChange, type OutboxChange } from '@/lib/offline/outbox-rules'

// The meals screen's writes (spec "Ticking", D12): a tick is an upsert of
// `meal_logs` on (athlete_id, meal_id, logged_on) with the option eaten;
// changing the option is the same upsert; unticking deletes the row by that
// key. No id (the server creates it), never updated_at.

type MealTarget = {
  userId: string
  mealId: string
  /** The local date the meal was eaten, YYYY-MM-DD. */
  date: string
}

function key(target: MealTarget) {
  return {
    athlete_id: target.userId,
    meal_id: target.mealId,
    logged_on: target.date,
  }
}

/** Ticks a meal, or changes the option of a ticked one. */
export function tickChange(
  target: MealTarget & { optionId: string | null },
): OutboxChange {
  return standaloneChange({
    userId: target.userId,
    table: 'meal_logs',
    key: key(target),
    op: 'upsert',
    patch: { meal_option_id: target.optionId },
    context: { kind: 'meals', date: target.date },
  })
}

/** Unticks a meal: deletes its log by natural key. */
export function untickChange(target: MealTarget): OutboxChange {
  return standaloneChange({
    userId: target.userId,
    table: 'meal_logs',
    key: key(target),
    op: 'delete',
    patch: {},
    context: { kind: 'meals', date: target.date },
  })
}
