import { describe, expect, it } from 'vitest'

import { itemFormSchema } from './item-form'

const units: Record<string, number | null> = { egg: 60, oats: null }
const unitGramsOf = (foodId: string) => units[foodId] ?? null
const schema = itemFormSchema(unitGramsOf, 'es')

describe('itemFormSchema', () => {
  it('reads grams with a decimal comma', () => {
    expect(schema.parse({ foodId: 'oats', amount: '80,5', unit: 'g' })).toEqual(
      {
        foodId: 'oats',
        amount: 80.5,
        amountUnit: 'g',
      },
    )
  })

  it('accepts units for a food that has one', () => {
    expect(schema.parse({ foodId: 'egg', amount: '2', unit: 'unit' })).toEqual({
      foodId: 'egg',
      amount: 2,
      amountUnit: 'unit',
    })
  })

  it('refuses units for a food without one', () => {
    const result = schema.safeParse({
      foodId: 'oats',
      amount: '2',
      unit: 'unit',
    })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe(
      'nutrition.form.errors.noUnit',
    )
  })

  it('requires a food and an amount above 0', () => {
    const result = schema.safeParse({ foodId: '', amount: '0', unit: 'g' })
    expect(result.error?.issues.map((issue) => issue.message).sort()).toEqual([
      'nutrition.form.errors.amount',
      'nutrition.form.errors.foodRequired',
    ])
  })

  it('refuses Spanish thousands ("1.000") in es, reads them as decimals in en', () => {
    const result = schema.safeParse({
      foodId: 'oats',
      amount: '1.000',
      unit: 'g',
    })
    expect(result.success).toBe(false)
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      'nutrition.form.errors.thousands',
    ])
    expect(
      itemFormSchema(unitGramsOf, 'en').parse({
        foodId: 'oats',
        amount: '1.000',
        unit: 'g',
      }).amount,
    ).toBe(1)
  })
})
