import { describe, expect, it } from 'vitest'

import {
  foodFormDefaults,
  foodFormSchema,
  type FoodFormValues,
} from './food-form'

const valid: FoodFormValues = {
  name: '  Huevo L ',
  brand: '',
  protein: '12,5',
  carbs: '0.7',
  fat: '9,5',
  unitName: 'huevo L',
  unitGrams: '60',
}

/** The error message (an i18n key) of each failing field. */
function errors(values: FoodFormValues): Record<string, string> {
  const result = foodFormSchema('es').safeParse(values)
  if (result.success) return {}
  return Object.fromEntries(
    result.error.issues.map((issue) => [issue.path.join('.'), issue.message]),
  )
}

describe('foodFormSchema', () => {
  it('trims, reads decimal commas and blank optional fields as null', () => {
    expect(foodFormSchema('es').parse(valid)).toEqual({
      name: 'Huevo L',
      brand: null,
      protein_g: 12.5,
      carbs_g: 0.7,
      fat_g: 9.5,
      unit_name: 'huevo L',
      unit_grams: 60,
    })
    expect(
      foodFormSchema('es').parse({
        ...valid,
        brand: ' Marca ',
        unitName: '',
        unitGrams: '',
      }),
    ).toMatchObject({ brand: 'Marca', unit_name: null, unit_grams: null })
  })

  it('requires a name', () => {
    expect(errors({ ...valid, name: '  ' })).toEqual({
      name: 'nutrition.form.errors.nameRequired',
    })
  })

  it('requires each macro as a number from 0 to 100', () => {
    expect(errors({ ...valid, protein: '', carbs: '100,5', fat: 'x' })).toEqual(
      {
        protein: 'nutrition.form.errors.macro',
        carbs: 'nutrition.form.errors.macro',
        fat: 'nutrition.form.errors.macro',
      },
    )
    expect(errors({ ...valid, protein: '0', carbs: '100' })).toEqual({})
  })

  it('needs both unit fields or neither', () => {
    expect(errors({ ...valid, unitGrams: '' })).toEqual({
      unitGrams: 'nutrition.form.errors.unitIncomplete',
    })
    expect(errors({ ...valid, unitName: '' })).toEqual({
      unitName: 'nutrition.form.errors.unitIncomplete',
    })
  })

  it('needs unit grams above 0', () => {
    expect(errors({ ...valid, unitGrams: '0' })).toEqual({
      unitGrams: 'nutrition.form.errors.unitGrams',
    })
  })
  it('refuses Spanish thousands ("1.000") in es, reads them as decimals in en', () => {
    expect(errors({ ...valid, protein: '1.000', unitGrams: '1.000' })).toEqual({
      protein: 'nutrition.form.errors.thousands',
      unitGrams: 'nutrition.form.errors.thousands',
    })
    expect(
      foodFormSchema('en').parse({ ...valid, protein: '1.000' }),
    ).toMatchObject({
      protein_g: 1,
    })
  })
})

describe('foodFormDefaults', () => {
  it('is blank for a new food and shows a stored food with the locale separator', () => {
    expect(foodFormDefaults(null, 'es').name).toBe('')
    expect(
      foodFormDefaults(
        {
          name: 'Huevo L',
          brand: null,
          protein_g: 12.5,
          carbs_g: 0.7,
          fat_g: 9.5,
          unit_name: 'huevo L',
          unit_grams: 60,
        },
        'es',
      ),
    ).toEqual({ ...valid, name: 'Huevo L', carbs: '0,7' })
  })
})
