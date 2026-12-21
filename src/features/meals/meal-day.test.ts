import { describe, expect, it } from 'vitest'

import {
  dayTotals,
  type FoodMacros,
  type Macros,
} from '@/features/nutrition/macros'

import type { MealLogRow } from './meal-logs-cache'
import {
  dayTarget,
  eatenMacros,
  optionEaten,
  otherPlanTicks,
  shownMeals,
  targetOn,
  type PlanLike,
} from './meal-day'

// Invented foods: per 100 g.
const rice: FoodMacros = {
  protein_g: 7,
  carbs_g: 78,
  fat_g: 1,
  unit_grams: null,
}
const egg: FoodMacros = {
  protein_g: 12.5,
  carbs_g: 0.5,
  fat_g: 10,
  unit_grams: 63,
}

function option(id: string, position: number, grams: number) {
  return {
    id,
    position,
    created_at: '2026-12-01T10:00:00Z',
    meal_option_items: [{ amount: grams, amount_unit: 'g', food: rice }],
  }
}

function meal(
  id: string,
  dayType: string,
  options = [option(`${id}-o1`, 1, 100)],
) {
  return { id, day_type: dayType, meal_options: options }
}

const breakfast = meal('breakfast', 'all', [
  option('b-o1', 1, 100),
  {
    id: 'b-o2',
    position: 2,
    created_at: '2026-12-01T10:00:00Z',
    meal_option_items: [{ amount: 2, amount_unit: 'unit', food: egg }],
  },
])
const intra = meal('intra', 'training')
const restSnack = meal('rest-snack', 'rest')
const active: PlanLike = {
  id: 'plan-2',
  meals: [breakfast, intra, restSnack],
}
const old: PlanLike = { id: 'plan-1', meals: [meal('old-lunch', 'all')] }

function tick(mealId: string, optionId: string | null = null): MealLogRow {
  return {
    athlete_id: 'u1',
    meal_id: mealId,
    logged_on: '2026-12-12',
    meal_option_id: optionId,
  }
}

const RICE_100: Macros = { protein: 7, carbs: 78, fat: 1 }

describe('shownMeals', () => {
  it('shows the meals for all days and for the day type, in order', () => {
    expect(shownMeals(active, 'training', []).map((m) => m.id)).toEqual([
      'breakfast',
      'intra',
    ])
    expect(shownMeals(active, 'rest', []).map((m) => m.id)).toEqual([
      'breakfast',
      'rest-snack',
    ])
  })

  it('keeps a meal of the other day type when it is ticked', () => {
    expect(
      shownMeals(active, 'rest', [tick('intra')]).map((m) => m.id),
    ).toEqual(['breakfast', 'intra', 'rest-snack'])
  })
})

describe('otherPlanTicks', () => {
  it('lists the ticks of meals that are not in the active plan', () => {
    const result = otherPlanTicks([active, old], 'plan-2', [
      tick('breakfast'),
      tick('old-lunch', 'old-lunch-o1'),
    ])
    expect(result).toHaveLength(1)
    expect(result[0]?.meal.id).toBe('old-lunch')
    expect(result[0]?.tick.meal_option_id).toBe('old-lunch-o1')
  })

  it('lists every tick when there is no active plan', () => {
    expect(otherPlanTicks([old], null, [tick('old-lunch')])).toHaveLength(1)
  })

  it('skips a tick whose meal is not cached', () => {
    expect(otherPlanTicks([active], 'plan-2', [tick('gone')])).toEqual([])
  })
})

describe('optionEaten and eatenMacros', () => {
  it('uses the chosen option', () => {
    expect(optionEaten(breakfast, 'b-o2')?.id).toBe('b-o2')
  })

  it('uses option 1 when none is chosen or the id is not the meal’s', () => {
    expect(optionEaten(breakfast, null)?.id).toBe('b-o1')
    expect(optionEaten(breakfast, 'other')?.id).toBe('b-o1')
    expect(optionEaten({ meal_options: [] }, null)).toBeNull()
  })

  it('sums the eaten options', () => {
    expect(
      eatenMacros([
        { meal: breakfast, optionId: 'b-o2' },
        { meal: intra, optionId: null },
      ]),
    ).toEqual({ protein: 22.75, carbs: 78.63, fat: 13.6 })
  })
})

describe('targetOn', () => {
  const rows = [
    {
      effective_on: '2026-12-01',
      day_type: 'training',
      protein_g: 180,
      carbs_g: 300,
      fat_g: 70,
    },
    {
      effective_on: '2026-12-20',
      day_type: 'training',
      protein_g: 190,
      carbs_g: 280,
      fat_g: 70,
    },
    {
      effective_on: '2026-12-05',
      day_type: 'rest',
      protein_g: 170,
      carbs_g: 200,
      fat_g: 70,
    },
  ]

  it('is the latest row of the day type up to the date', () => {
    expect(targetOn(rows, 'training', '2026-12-10')?.effective_on).toBe(
      '2026-12-01',
    )
    expect(targetOn(rows, 'training', '2026-12-20')?.effective_on).toBe(
      '2026-12-20',
    )
    expect(targetOn(rows, 'rest', '2026-12-10')?.effective_on).toBe(
      '2026-12-05',
    )
  })

  it('is null before the first row, never a future row', () => {
    expect(targetOn(rows, 'training', '2026-11-30')).toBeNull()
    expect(targetOn(rows, 'rest', '2026-12-04')).toBeNull()
  })
})

describe('dayTarget', () => {
  it('is the saved target when there is one', () => {
    const rows = [
      {
        effective_on: '2026-12-01',
        day_type: 'rest',
        protein_g: 150,
        carbs_g: 200,
        fat_g: 60,
      },
    ]
    expect(dayTarget(rows, active.meals, 'rest', '2026-12-12')).toEqual({
      macros: { protein: 150, carbs: 200, fat: 60 },
      source: 'target',
      effectiveOn: '2026-12-01',
    })
  })

  it('is the plan’s own totals otherwise', () => {
    expect(dayTarget([], active.meals, 'training', '2026-12-12')).toEqual({
      macros: dayTotals(active.meals).training,
      source: 'plan',
      effectiveOn: null,
    })
    expect(dayTotals(active.meals).training).toEqual({
      protein: 2 * RICE_100.protein,
      carbs: 2 * RICE_100.carbs,
      fat: 2 * RICE_100.fat,
    })
  })
})
