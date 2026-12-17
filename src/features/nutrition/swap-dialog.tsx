import { zodResolver } from '@hookform/resolvers/zod'
import { useId } from 'react'
import { Controller, useForm } from 'react-hook-form'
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
import { Textarea } from '@/components/ui/textarea'
import { FormError, TextField } from '@/features/auth/form-fields'
import { useTrainerId } from '@/features/library/library-api'

import { numberText } from './food-form'
import { FoodPicker } from './food-picker'
import {
  saveSwap,
  useNutritionMutation,
  type Food,
  type Swap,
} from './nutrition-api'
import { nutritionErrorKey } from './nutrition-errors'
import {
  GROUP_LABELS,
  NUTRIENT_GROUPS,
  swapFormSchema,
  type SwapFormValues,
  type SwapInput,
} from './swap-form'
import { useFormError } from './use-form-error'

/**
 * The add/edit swap dialog (D10). `swap` null adds one. Mounted only while
 * open, so it starts from the swap's values every time.
 */
export function SwapDialog({
  open,
  onOpenChange,
  swap,
  foods,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  swap: Swap | null
  foods: readonly Food[]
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
            {t(
              swap
                ? 'nutrition.swapForm.editTitle'
                : 'nutrition.swapForm.addTitle',
            )}
          </DialogTitle>
          <DialogDescription>
            {t('nutrition.swapForm.description')}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <SwapForm
            swap={swap}
            foods={foods}
            onSaved={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function SwapForm({
  swap,
  foods,
  onSaved,
}: {
  swap: Swap | null
  foods: readonly Food[]
  onSaved: () => void
}) {
  const { t, i18n } = useTranslation()
  const trainerId = useTrainerId()
  const fieldError = useFormError()
  const groupId = useId()
  const noteId = useId()
  const form = useForm<SwapFormValues, unknown, SwapInput>({
    resolver: zodResolver(swapFormSchema),
    defaultValues: swap
      ? {
          group: (NUTRIENT_GROUPS as readonly string[]).includes(
            swap.nutrient_group,
          )
            ? (swap.nutrient_group as SwapFormValues['group'])
            : '',
          fromFoodId: swap.from_food_id,
          toFoodId: swap.to_food_id,
          factor: numberText(swap.factor, i18n.language),
          factorMax:
            swap.factor_max === null
              ? ''
              : numberText(swap.factor_max, i18n.language),
          note: swap.note ?? '',
        }
      : {
          group: '',
          fromFoodId: '',
          toFoodId: '',
          factor: '',
          factorMax: '',
          note: '',
        },
  })
  const errors = form.formState.errors
  const save = useNutritionMutation((input: SwapInput) =>
    saveSwap({ trainerId, id: swap?.id ?? null, swap: input }),
  )
  const submit = form.handleSubmit((input) =>
    save.mutate(input, { onSuccess: onSaved }),
  )

  return (
    <form noValidate className="space-y-4" onSubmit={(e) => void submit(e)}>
      <div className="space-y-1.5">
        <label htmlFor={groupId} className="text-sm font-medium">
          {t('nutrition.swapForm.group')}
        </label>
        <Controller
          control={form.control}
          name="group"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger
                id={groupId}
                aria-invalid={errors.group ? true : undefined}
                className="h-11 w-full text-base data-[size=default]:h-11"
              >
                <SelectValue
                  placeholder={t('nutrition.swapForm.groupPlaceholder')}
                />
              </SelectTrigger>
              <SelectContent position="popper">
                {NUTRIENT_GROUPS.map((group) => (
                  <SelectItem
                    key={group}
                    value={group}
                    className="min-h-11 text-base"
                  >
                    {t(GROUP_LABELS[group])}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {errors.group ? (
          <p role="alert" className="text-sm text-destructive">
            {fieldError(errors.group.message)}
          </p>
        ) : null}
      </div>
      <Controller
        control={form.control}
        name="fromFoodId"
        render={({ field }) => (
          <FoodPicker
            label={t('nutrition.swapForm.from')}
            foods={foods}
            value={field.value}
            onChange={field.onChange}
            error={fieldError(errors.fromFoodId?.message)}
          />
        )}
      />
      <Controller
        control={form.control}
        name="toFoodId"
        render={({ field }) => (
          <FoodPicker
            label={t('nutrition.swapForm.to')}
            foods={foods}
            value={field.value}
            onChange={field.onChange}
            error={fieldError(errors.toFoodId?.message)}
          />
        )}
      />
      <div className="grid grid-cols-2 gap-2">
        <TextField
          label={t('nutrition.swapForm.factor')}
          inputMode="decimal"
          autoComplete="off"
          {...form.register('factor')}
          error={fieldError(errors.factor?.message)}
        />
        <TextField
          label={t('nutrition.swapForm.factorMax')}
          inputMode="decimal"
          autoComplete="off"
          {...form.register('factorMax')}
          error={fieldError(errors.factorMax?.message)}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        {t('nutrition.swapForm.factorHint')}
      </p>
      <div className="space-y-1.5">
        <label htmlFor={noteId} className="text-sm font-medium">
          {t('nutrition.swapForm.note')}
        </label>
        <Textarea
          id={noteId}
          rows={3}
          className="min-h-20 text-base md:text-base"
          {...form.register('note')}
        />
      </div>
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
