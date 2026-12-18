import { describe, expect, it } from 'vitest'

import {
  dayTotals,
  diffMacros,
  firstOption,
  itemGrams,
  itemMacros,
  kcal,
  latestTargets,
  mealTarget,
  optionMacros,
  sortByDisplayOrder,
  sumMacros,
} from './macros'

const egg = { protein_g: 12.5, carbs_g: 0.7, fat_g: 9.5, unit_grams: 60 }
const oats = { protein_g: 13.5, carbs_g: 58.7, fat_g: 7, unit_grams: null }

/** An item whose food gives exactly `p`/`c`/`f` grams for 100 g. */
function item(p: number, c: number, f: number) {
  return {
    amount: 100,
    amount_unit: 'g',
    food: { protein_g: p, carbs_g: c, fat_g: f, unit_grams: null },
  }
}

function option(
  id: string,
  position: number,
  createdAt: string,
  items: ReturnType<typeof item>[],
) {
  return { id, position, created_at: createdAt, meal_option_items: items }
}

describe('kcal', () => {
  it('is 4·P + 4·C + 9·F', () => {
    expect(kcal({ protein: 30, carbs: 60, fat: 15 })).toBe(495)
    expect(kcal({ protein: 0, carbs: 0, fat: 0 })).toBe(0)
  })
})

describe('itemGrams', () => {
  it('is the amount for grams', () => {
    expect(itemGrams({ amount: 80, amount_unit: 'g', food: oats })).toBe(80)
  })

  it('is amount × unit_grams for units', () => {
    expect(itemGrams({ amount: 2, amount_unit: 'unit', food: egg })).toBe(120)
    expect(itemGrams({ amount: 1.5, amount_unit: 'unit', food: egg })).toBe(90)
  })
})

describe('itemMacros and optionMacros', () => {
  it('scales the food per 100 g to the item grams', () => {
    const macros = itemMacros({ amount: 2, amount_unit: 'unit', food: egg })
    expect(macros.protein).toBeCloseTo(15)
    expect(macros.carbs).toBeCloseTo(0.84)
    expect(macros.fat).toBeCloseTo(11.4)
  })

  it('sums the items of an option, unrounded', () => {
    const macros = optionMacros([
      { amount: 80, amount_unit: 'g', food: oats },
      { amount: 2, amount_unit: 'unit', food: egg },
    ])
    expect(macros.protein).toBeCloseTo(10.8 + 15)
    expect(macros.carbs).toBeCloseTo(46.96 + 0.84)
    expect(macros.fat).toBeCloseTo(5.6 + 11.4)
  })

  it('drops binary float noise: 150 g of a 0.3 g fat food is 0.45 g', () => {
    const banana = { protein_g: 1.1, carbs_g: 20, fat_g: 0.3, unit_grams: null }
    const macros = itemMacros({ amount: 150, amount_unit: 'g', food: banana })
    expect(macros.fat).toBe(0.45)
    expect(macros.protein).toBe(1.65)
  })

  it('is zero for an option without items', () => {
    expect(optionMacros([])).toEqual({ protein: 0, carbs: 0, fat: 0 })
  })
})

describe('sumMacros and diffMacros', () => {
  it('drops binary float noise in sums and differences', () => {
    expect(
      sumMacros([
        { protein: 12.95, carbs: 0, fat: 0 },
        { protein: 0.1, carbs: 0, fat: 0 },
      ]).protein,
    ).toBe(13.05)
    expect(
      diffMacros(
        { protein: 0.3, carbs: 0, fat: 0 },
        { protein: 0.1, carbs: 0, fat: 0 },
      ).protein,
    ).toBe(0.2)
    expect(kcal({ protein: 0.1, carbs: 0.2, fat: 0 })).toBe(1.2)
  })

  it('adds and subtracts per macro', () => {
    expect(
      sumMacros([
        { protein: 1, carbs: 2, fat: 3 },
        { protein: 10, carbs: 20, fat: 30 },
      ]),
    ).toEqual({ protein: 11, carbs: 22, fat: 33 })
    expect(
      diffMacros(
        { protein: 10, carbs: 20, fat: 5 },
        { protein: 10, carbs: 24, fat: 5 },
      ),
    ).toEqual({ protein: 0, carbs: -4, fat: 0 })
  })
})

describe('display order and option 1', () => {
  const a = option('b', 0, '2026-12-01T08:00:00+00:00', [])
  const b = option('a', 0, '2026-12-02T08:00:00+00:00', [])
  const c = option('c', 1, '2026-11-01T08:00:00+00:00', [])

  it('orders by position, then created_at, then id', () => {
    expect(sortByDisplayOrder([c, b, a]).map((row) => row.id)).toEqual([
      'b',
      'a',
      'c',
    ])
    const sameTime = option('a', 0, '2026-12-01T08:00:00+00:00', [])
    expect(sortByDisplayOrder([a, sameTime]).map((row) => row.id)).toEqual([
      'a',
      'b',
    ])
  })

  it('option 1 is the lowest position; ties go to the earliest created', () => {
    expect(firstOption([c, b, a])?.id).toBe('b')
    expect(firstOption([c])?.id).toBe('c')
    expect(firstOption([])).toBeNull()
  })

  it('a meal target is its option 1 macros; no options is zero', () => {
    const meal = {
      meal_options: [
        option('x', 1, '2026-12-01T08:00:00+00:00', [item(50, 50, 50)]),
        option('y', 0, '2026-12-01T08:00:00+00:00', [item(10, 20, 5)]),
      ],
    }
    expect(mealTarget(meal)).toEqual({ protein: 10, carbs: 20, fat: 5 })
    expect(mealTarget({ meal_options: [] })).toEqual({
      protein: 0,
      carbs: 0,
      fat: 0,
    })
  })
})

describe('dayTotals', () => {
  it('sums all + training meals for training days, all + rest for rest days', () => {
    const at = '2026-12-01T08:00:00+00:00'
    const meals = [
      {
        day_type: 'all',
        meal_options: [option('1', 0, at, [item(10, 20, 5)])],
      },
      {
        day_type: 'training',
        meal_options: [option('2', 0, at, [item(0, 40, 0)])],
      },
      { day_type: 'rest', meal_options: [option('3', 0, at, [item(5, 0, 0)])] },
      { day_type: 'all', meal_options: [] },
    ]
    const totals = dayTotals(meals)
    expect(totals.training).toEqual({ protein: 10, carbs: 60, fat: 5 })
    expect(totals.rest).toEqual({ protein: 15, carbs: 20, fat: 5 })
  })
})

describe('latestTargets', () => {
  const today = '2026-12-18'

  it('picks the latest effective_on up to today, per day type', () => {
    const rows = [
      { id: '1', day_type: 'training', effective_on: '2026-11-01' },
      { id: '2', day_type: 'training', effective_on: '2026-12-14' },
      { id: '3', day_type: 'rest', effective_on: '2026-11-01' },
      { id: '4', day_type: 'training', effective_on: '2026-12-01' },
      { id: '5', day_type: 'training', effective_on: '2026-12-28' },
      { id: '6', day_type: 'rest', effective_on: '2026-12-18' },
    ]
    const latest = latestTargets(rows, today)
    expect(latest.training?.id).toBe('2')
    expect(latest.rest?.id).toBe('6')
    expect(latestTargets([], today)).toEqual({ training: null, rest: null })
  })

  it('falls back to the earliest future target when none has started', () => {
    const rows = [
      { id: '1', day_type: 'training', effective_on: '2027-01-11' },
      { id: '2', day_type: 'training', effective_on: '2026-12-21' },
      { id: '3', day_type: 'rest', effective_on: '2026-12-01' },
    ]
    const latest = latestTargets(rows, today)
    expect(latest.training?.id).toBe('2')
    expect(latest.rest?.id).toBe('3')
  })
})
