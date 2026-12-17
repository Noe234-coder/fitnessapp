import { zodResolver } from '@hookform/resolvers/zod'
import { useId, useMemo } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { FormError, TextField } from '@/features/auth/form-fields'
import { LoadError, Loading } from '@/features/builder/builder-ui'

import { parseDecimal } from './decimal'
import { numberText } from './food-form'
import { FoodPicker } from './food-picker'
import { formatGrams } from './format'
import {
  itemFormSchema,
  type ItemFormValues,
  type ItemInput,
} from './item-form'
import { itemGrams } from './macros'
import {
  addItem,
  updateItem,
  useFoods,
  useNutritionMutation,
  type Food,
  type MealOptionItem,
  type Owner,
} from './nutrition-api'
import { nutritionErrorKey } from './nutrition-errors'
import { useFormError } from './use-form-error'

/**
 * Adds a food to an option, or edits an item: the food (searched in his
 * library; archived foods are not offered), the amount, and its unit (g /
 * ml, or the food's own unit when it has one).
 */
export function ItemDialog({
  open,
  onOpenChange,
  option,
  item,
  position,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  option: Owner & { id: string }
  /** Null adds a new item at `position`. */
  item: MealOptionItem | null
  position: number
}) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="text-lg">
            {t(item ? 'nutrition.items.editTitle' : 'nutrition.items.addTitle')}
          </DialogTitle>
          <DialogDescription>
            {t('nutrition.items.description')}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <ItemFormLoader
            option={option}
            item={item}
            position={position}
            onSaved={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function ItemFormLoader(props: {
  option: Owner & { id: string }
  item: MealOptionItem | null
  position: number
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const foods = useFoods()
  if (foods.isPending) return <Loading />
  if (foods.isError) {
    return (
      <LoadError
        message={t('nutrition.foods.loadError')}
        onRetry={() => void foods.refetch()}
      />
    )
  }
  return <ItemForm {...props} foods={foods.data} />
}

function ItemForm({
  option,
  item,
  position,
  foods,
  onSaved,
}: {
  option: Owner & { id: string }
  item: MealOptionItem | null
  position: number
  foods: Food[]
  onSaved: () => void
}) {
  const { t, i18n } = useTranslation()
  const fieldError = useFormError()
  const unitId = useId()
  const schema = useMemo(
    () =>
      itemFormSchema(
        (foodId) =>
          foods.find((food) => food.id === foodId)?.unit_grams ?? null,
      ),
    [foods],
  )
  const form = useForm<ItemFormValues, unknown, ItemInput>({
    resolver: zodResolver(schema),
    defaultValues: {
      foodId: item?.food_id ?? '',
      amount: item ? numberText(item.amount, i18n.language) : '',
      unit: item?.amount_unit === 'unit' ? 'unit' : 'g',
    },
  })
  const errors = form.formState.errors
  const [foodId, unit, amount] = useWatch({
    control: form.control,
    name: ['foodId', 'unit', 'amount'],
  })
  const food = foods.find((row) => row.id === foodId) ?? null
  const hasUnit = food?.unit_name != null && food.unit_grams !== null

  const save = useNutritionMutation((input: ItemInput) =>
    item
      ? updateItem({ id: item.id, item: input })
      : addItem({ option, item: input, position }),
  )
  const submit = form.handleSubmit((input) =>
    save.mutate(input, { onSuccess: onSaved }),
  )

  // "2 × huevo L = 120 g", while typing.
  const typedAmount = parseDecimal(amount) ?? 0
  const unitPreview =
    hasUnit && unit === 'unit' && food && typedAmount > 0
      ? t('nutrition.items.unitPreview', {
          amount: formatGrams(typedAmount, i18n.language),
          unit: food.unit_name,
          grams: formatGrams(
            itemGrams({ amount: typedAmount, amount_unit: 'unit', food }),
            i18n.language,
          ),
        })
      : null

  return (
    <form noValidate className="space-y-4" onSubmit={(e) => void submit(e)}>
      <Controller
        control={form.control}
        name="foodId"
        render={({ field }) => (
          <FoodPicker
            label={t('nutrition.items.food')}
            foods={foods}
            value={field.value}
            onChange={(id) => {
              field.onChange(id)
              // A food without a unit can only be weighed.
              const next = foods.find((row) => row.id === id)
              if (next?.unit_grams == null) form.setValue('unit', 'g')
            }}
            error={fieldError(errors.foodId?.message)}
          />
        )}
      />
      <div className="grid grid-cols-2 gap-2">
        <TextField
          label={t('nutrition.items.amount')}
          inputMode="decimal"
          autoComplete="off"
          {...form.register('amount')}
          error={fieldError(errors.amount?.message)}
        />
        <div className="space-y-1.5">
          <label htmlFor={unitId} className="text-sm font-medium">
            {t('nutrition.items.unit')}
          </label>
          <Controller
            control={form.control}
            name="unit"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  id={unitId}
                  aria-invalid={errors.unit ? true : undefined}
                  className="h-11 w-full text-base data-[size=default]:h-11"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value="g" className="min-h-11 text-base">
                    {t('nutrition.items.grams')}
                  </SelectItem>
                  {hasUnit || field.value === 'unit' ? (
                    <SelectItem value="unit" className="min-h-11 text-base">
                      {food?.unit_name ?? t('nutrition.items.unitFallback')}
                    </SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            )}
          />
        </div>
      </div>
      {errors.unit ? (
        <p role="alert" className="text-sm text-destructive">
          {fieldError(errors.unit.message)}
        </p>
      ) : null}
      {unitPreview ? (
        <p className="text-sm text-muted-foreground">{unitPreview}</p>
      ) : null}
      {save.isError ? (
        <FormError>{t(nutritionErrorKey(save.error))}</FormError>
      ) : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 text-base"
          >
            {t('nutrition.cancel')}
          </Button>
        </DialogClose>
        <Button
          type="submit"
          size="lg"
          className="h-11 text-base"
          disabled={save.isPending}
        >
          {t(save.isPending ? 'nutrition.saving' : 'nutrition.save')}
        </Button>
      </DialogFooter>
    </form>
  )
}
