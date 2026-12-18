import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FormError, TextField } from '@/features/auth/form-fields'
import { useTrainerId } from '@/features/library/library-api'

import { isThousandsGrouping, parseDecimal } from './decimal'
import {
  foodFormDefaults,
  foodFormSchema,
  type FoodFormValues,
  type FoodInput,
} from './food-form'
import { formatKcal } from './format'
import { kcal } from './macros'
import {
  createFood,
  updateFood,
  useNutritionMutation,
  type Food,
} from './nutrition-api'
import { nutritionErrorKey } from './nutrition-errors'
import { DialogCancelButton, PendingDialog } from './pending-dialog'
import { useDialogPending } from './pending-dialog-context'
import { useFormError } from './use-form-error'

/**
 * The add/edit food dialog. `food` null adds a new food. The form is mounted
 * only while the dialog is open, so it starts from the food's values.
 */
export function FoodDialog({
  open,
  onOpenChange,
  food,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  food: Food | null
}) {
  const { t } = useTranslation()
  return (
    <PendingDialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="text-lg">
            {t(
              food
                ? 'nutrition.foodForm.editTitle'
                : 'nutrition.foodForm.addTitle',
            )}
          </DialogTitle>
          <DialogDescription>
            {t('nutrition.foodForm.description')}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <FoodForm food={food} onSaved={() => onOpenChange(false)} />
        ) : null}
      </DialogContent>
    </PendingDialog>
  )
}

function FoodForm({
  food,
  onSaved,
}: {
  food: Food | null
  onSaved: () => void
}) {
  const { t, i18n } = useTranslation()
  const trainerId = useTrainerId()
  const fieldError = useFormError()
  const form = useForm<FoodFormValues, unknown, FoodInput>({
    resolver: zodResolver(foodFormSchema(i18n.language)),
    defaultValues: foodFormDefaults(food, i18n.language),
  })
  const errors = form.formState.errors
  const save = useNutritionMutation((input: FoodInput) =>
    food
      ? updateFood({ id: food.id, food: input })
      : createFood({ trainerId, food: input }),
  )
  useDialogPending(save.isPending)

  // kcal per 100 g, while typing (4/4/9; never stored).
  const [protein, carbs, fat] = useWatch({
    control: form.control,
    name: ['protein', 'carbs', 'fat'],
  })
  const typed = [protein, carbs, fat].map((text) =>
    isThousandsGrouping(text, i18n.language) ? null : parseDecimal(text),
  )
  const preview = typed.every((value) => value !== null)
    ? formatKcal(
        kcal({
          protein: typed[0] ?? 0,
          carbs: typed[1] ?? 0,
          fat: typed[2] ?? 0,
        }),
        i18n.language,
      )
    : null

  const submit = form.handleSubmit((input) =>
    save.mutate(input, { onSuccess: onSaved }),
  )

  return (
    <form noValidate className="space-y-4" onSubmit={(e) => void submit(e)}>
      <TextField
        label={t('nutrition.foodForm.name')}
        autoComplete="off"
        {...form.register('name')}
        error={fieldError(errors.name?.message)}
      />
      <TextField
        label={t('nutrition.foodForm.brand')}
        autoComplete="off"
        {...form.register('brand')}
        error={fieldError(errors.brand?.message)}
      />
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">
          {t('nutrition.foodForm.per100')}
        </legend>
        <div className="grid grid-cols-3 gap-2">
          <TextField
            label={t('nutrition.macros.protein')}
            inputMode="decimal"
            autoComplete="off"
            {...form.register('protein')}
            error={fieldError(errors.protein?.message)}
          />
          <TextField
            label={t('nutrition.macros.carbs')}
            inputMode="decimal"
            autoComplete="off"
            {...form.register('carbs')}
            error={fieldError(errors.carbs?.message)}
          />
          <TextField
            label={t('nutrition.macros.fat')}
            inputMode="decimal"
            autoComplete="off"
            {...form.register('fat')}
            error={fieldError(errors.fat?.message)}
          />
        </div>
        <p className="text-sm text-muted-foreground">
          {preview === null
            ? t('nutrition.foodForm.kcalHint')
            : t('nutrition.foodForm.kcalPreview', { kcal: preview })}
        </p>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">
          {t('nutrition.foodForm.unit')}
        </legend>
        <p className="text-sm text-muted-foreground">
          {t('nutrition.foodForm.unitHint')}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <TextField
            label={t('nutrition.foodForm.unitName')}
            placeholder={t('nutrition.foodForm.unitNamePlaceholder')}
            autoComplete="off"
            {...form.register('unitName')}
            error={fieldError(errors.unitName?.message)}
          />
          <TextField
            label={t('nutrition.foodForm.unitGrams')}
            inputMode="decimal"
            autoComplete="off"
            {...form.register('unitGrams')}
            error={fieldError(errors.unitGrams?.message)}
          />
        </div>
      </fieldset>
      {save.isError ? (
        <FormError>{t(nutritionErrorKey(save.error))}</FormError>
      ) : null}
      <DialogFooter>
        <DialogCancelButton />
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
