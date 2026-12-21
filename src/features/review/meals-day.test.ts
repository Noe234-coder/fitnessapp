import { describe, expect, it } from 'vitest'

import { isTrainingDate, mealsDay, targetOn } from './meals-day'

const food = (protein: number, carbs: number, fat: number) => ({
  protein_g: protein,
  carbs_g: carbs,
  fat_g: fat,
  unit_grams: null,
})

const option = (id: string, position: number, grams: number) => ({
  id,
  position,
  created_at: '2026-12-01T00:00:00+00:00',
  label: null,
  meal_option_items: [
    // 100 g of a food with 20 P, 50 C, 10 F per 100 g, scaled.
    { amount: grams, amount_unit: 'g', food: food(20, 50, 10) },
  ],
})

const meal = (
  id: string,
  position: number,
  dayType: string,
  options = [option(`${id}-o1`, 1, 100), option(`${id}-o2`, 2, 200)],
) => ({
  id,
  name: `Meal ${id}`,
  position,
  created_at: '2026-12-01T00:00:00+00:00',
  day_type: dayType,
  meal_options: options,
})

const active = {
  id: 'p2',
  status: 'active',
  meals: [meal('breakfast', 1, 'all'), meal('intra', 2, 'training')],
}
const older = { id: 'p1', status: 'archived', meals: [meal('old', 1, 'all')] }

const log = (mealId: string, optionId: string | null) => ({
  meal_id: mealId,
  logged_on: '2026-12-16',
  meal_option_id: optionId,
})

describe('isTrainingDate', () => {
  it('is a training day when a session was performed that date', () => {
    const sessions = [{ performed_on: '2026-12-15' }]
    expect(isTrainingDate(sessions, '2026-12-15')).toBe(true)
    expect(isTrainingDate(sessions, '2026-12-16')).toBe(false)
  })
})

describe('targetOn', () => {
  const rows = [
    {
      day_type: 'rest',
      effective_on: '2026-12-01',
      protein_g: 1,
      carbs_g: 1,
      fat_g: 1,
    },
    {
      day_type: 'rest',
      effective_on: '2026-12-10',
      protein_g: 2,
      carbs_g: 2,
      fat_g: 2,
    },
    {
      day_type: 'rest',
      effective_on: '2026-12-20',
      protein_g: 3,
      carbs_g: 3,
      fat_g: 3,
    },
  ]

  it('takes the latest row of that day type on or before the date', () => {
    expect(targetOn(rows, '2026-12-16', 'rest')?.protein_g).toBe(2)
    expect(targetOn(rows, '2026-12-10', 'rest')?.protein_g).toBe(2)
  })

  it('never falls back to a later row (unlike latestTargets)', () => {
    expect(targetOn(rows, '2026-11-30', 'rest')).toBeNull()
    expect(targetOn(rows, '2026-12-16', 'training')).toBeNull()
  })
})

describe('mealsDay', () => {
  it('shows the active plan meals of the day type with their ticks', () => {
    const day = mealsDay({
      plans: [active, older],
      logs: [log('breakfast', 'breakfast-o2')],
      dayType: 'rest',
      targets: [],
      date: '2026-12-16',
    })
    expect(day.meals.map((row) => row.meal.id)).toEqual(['breakfast'])
    expect(day.meals[0]?.log?.meal_option_id).toBe('breakfast-o2')
    expect(day.meals[0]?.option?.id).toBe('breakfast-o2')
    // 200 g of the option 2 food.
    expect(day.eaten).toEqual({ protein: 40, carbs: 100, fat: 20 })
    // No saved target: the plan's rest-day totals (option 1 of each meal).
    expect(day.target).toEqual({ protein: 20, carbs: 50, fat: 10 })
    expect(day.targetSource).toBe('plan')
  })

  it('keeps a ticked training-only meal on a rest day, and counts option 1 when none was chosen', () => {
    const day = mealsDay({
      plans: [active],
      logs: [log('intra', null)],
      dayType: 'rest',
      targets: [],
      date: '2026-12-16',
    })
    expect(day.meals.map((row) => row.meal.id)).toEqual(['breakfast', 'intra'])
    expect(day.meals[1]?.option).toBeNull()
    expect(day.eaten).toEqual({ protein: 20, carbs: 50, fat: 10 })
  })

  it('lists ticks of an older plan, and of a meal it cannot read', () => {
    const day = mealsDay({
      plans: [active, older],
      logs: [log('old', 'old-o1'), log('unknown', null)],
      dayType: 'training',
      targets: [
        {
          day_type: 'training',
          effective_on: '2026-12-01',
          protein_g: 150,
          carbs_g: 300,
          fat_g: 70,
        },
      ],
      date: '2026-12-16',
    })
    expect(day.meals.map((row) => row.meal.id)).toEqual(['breakfast', 'intra'])
    expect(day.olderTicks.map((row) => row.meal?.id ?? null)).toEqual([
      'old',
      null,
    ])
    expect(day.eaten).toEqual({ protein: 20, carbs: 50, fat: 10 })
    expect(day.target).toEqual({ protein: 150, carbs: 300, fat: 70 })
    expect(day.targetSource).toBe('saved')
  })

  it('has no meals and no plan target without an active plan', () => {
    const day = mealsDay({
      plans: [older],
      logs: [],
      dayType: 'rest',
      targets: [],
      date: '2026-12-16',
    })
    expect(day.meals).toEqual([])
    expect(day.target).toBeNull()
  })
})
