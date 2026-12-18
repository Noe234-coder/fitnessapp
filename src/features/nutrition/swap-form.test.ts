import { describe, expect, it } from 'vitest'

import { groupSwaps, swapFormSchema, type SwapFormValues } from './swap-form'

const valid: SwapFormValues = {
  group: 'carbs',
  fromFoodId: 'rice',
  toFoodId: 'pasta',
  factor: '1,2',
  factorMax: '1,3',
  note: '  Añade 5 g de aceite ',
}

function messages(values: SwapFormValues): string[] {
  const result = swapFormSchema('es').safeParse(values)
  return result.success ? [] : result.error.issues.map((issue) => issue.message)
}

describe('swapFormSchema', () => {
  it('reads a factor range and trims the note', () => {
    expect(swapFormSchema('es').parse(valid)).toEqual({
      nutrient_group: 'carbs',
      from_food_id: 'rice',
      to_food_id: 'pasta',
      factor: 1.2,
      factor_max: 1.3,
      note: 'Añade 5 g de aceite',
    })
  })

  it('reads a single factor (blank maximum) and a blank note as null', () => {
    expect(
      swapFormSchema('es').parse({ ...valid, factorMax: ' ', note: '' }),
    ).toMatchObject({ factor_max: null, note: null })
  })

  it('refuses a maximum below the factor', () => {
    expect(messages({ ...valid, factor: '1,3', factorMax: '1,2' })).toEqual([
      'nutrition.form.errors.factorMaxBelow',
    ])
    expect(messages({ ...valid, factor: '1,2', factorMax: '1,2' })).toEqual([])
  })

  it('refuses a zero or missing factor', () => {
    expect(messages({ ...valid, factor: '0', factorMax: '' })).toEqual([
      'nutrition.form.errors.factor',
    ])
    expect(messages({ ...valid, factor: '', factorMax: '' })).toEqual([
      'nutrition.form.errors.factor',
    ])
  })

  it('needs a group and two different foods', () => {
    expect(
      messages({ ...valid, group: '', fromFoodId: '', toFoodId: '' }).sort(),
    ).toEqual([
      'nutrition.form.errors.foodRequired',
      'nutrition.form.errors.foodRequired',
      'nutrition.form.errors.groupRequired',
    ])
    expect(messages({ ...valid, toFoodId: 'rice' })).toEqual([
      'nutrition.form.errors.sameFood',
    ])
  })
})

describe('swapFormSchema and Spanish thousands', () => {
  it('refuses "1.000" in es and reads it as 1 in en', () => {
    expect(messages({ ...valid, factor: '1.000', factorMax: '' })).toEqual([
      'nutrition.form.errors.thousands',
    ])
    expect(
      swapFormSchema('en').parse({ ...valid, factor: '1.000', factorMax: '' })
        .factor,
    ).toBe(1)
  })
})

describe('groupSwaps', () => {
  it('groups by nutrient group, sorted by from food then to food', () => {
    const swap = (id: string, group: string, from: string, to: string) => ({
      id,
      nutrient_group: group,
      from_food: { name: from },
      to_food: { name: to },
    })
    const grouped = groupSwaps([
      swap('1', 'carbs', 'Pasta', 'Arroz'),
      swap('2', 'protein', 'Pollo', 'Pavo'),
      swap('3', 'carbs', 'Arroz', 'Pasta'),
      swap('4', 'carbs', 'Arroz', 'Cuscús'),
    ])
    expect(grouped.carbs.map((row) => row.id)).toEqual(['4', '3', '1'])
    expect(grouped.protein.map((row) => row.id)).toEqual(['2'])
    expect(grouped.fat).toEqual([])
  })
})
