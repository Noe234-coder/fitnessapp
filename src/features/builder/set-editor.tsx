import { zodResolver } from '@hookform/resolvers/zod'
import { PlusIcon, Trash2Icon } from 'lucide-react'
import { useId, useMemo } from 'react'
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
  type Control,
  type FieldError,
  type UseFormReturn,
} from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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

import {
  savePrescription,
  useBuilderMutation,
  type DayExercise,
} from './builder-api'
import { builderErrorKey } from './builder-errors'
import { IconButton } from './builder-ui'
import { effectiveVersion, parseReps } from './prescription'
import {
  EFFORTS,
  TECHNIQUES,
  rowsFromSets,
  setFormSchema,
  type SetFormErrorKey,
  type SetFormOutput,
  type SetFormValues,
  type SetRowValues,
} from './set-form'

/**
 * Edits the sets of a day exercise for program week `week`. Saving writes the
 * version that starts at that week (D5): earlier weeks keep their sets;
 * later weeks follow the new ones, unless "only this week" is ticked.
 */
export function SetEditorDialog({
  open,
  onOpenChange,
  dayExercise,
  exerciseName,
  isWarmup,
  week,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  dayExercise: DayExercise
  exerciseName: string
  isWarmup: boolean
  week: number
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
            {t('builder.setEditor.title', { name: exerciseName, week })}
          </DialogTitle>
          <DialogDescription>
            {t('builder.setEditor.description', { week })}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <SetForm
            dayExercise={dayExercise}
            isWarmup={isWarmup}
            week={week}
            onSaved={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/** The text of a field error whose message is a SetFormErrorKey. */
function useFieldError() {
  const { t } = useTranslation()
  return (error: FieldError | undefined) => {
    const message = error?.message as SetFormErrorKey | undefined
    return message ? t(message) : null
  }
}

function SetForm({
  dayExercise,
  isWarmup,
  week,
  onSaved,
}: {
  dayExercise: DayExercise
  isWarmup: boolean
  week: number
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const onlyThisWeekId = useId()
  const schema = useMemo(() => setFormSchema(isWarmup), [isWarmup])
  const form = useForm<SetFormValues, unknown, SetFormOutput>({
    resolver: zodResolver(schema),
    defaultValues: {
      sets: rowsFromSets(
        effectiveVersion(dayExercise.exercise_prescriptions, week)
          ?.prescribed_sets ?? [],
        isWarmup,
      ),
      onlyThisWeek: false,
    },
  })
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'sets',
  })
  const save = useBuilderMutation(savePrescription)

  const submit = form.handleSubmit((values) =>
    save.mutate(
      {
        dayExerciseId: dayExercise.id,
        week,
        sets: values.sets,
        onlyThisWeek: values.onlyThisWeek,
      },
      { onSuccess: onSaved },
    ),
  )

  function addRow() {
    // A new set starts as a copy of the last one: his sets are usually alike.
    const rows = form.getValues('sets')
    const last = rows[rows.length - 1]
    if (last) append({ ...last })
  }

  return (
    <form noValidate className="space-y-4" onSubmit={(e) => void submit(e)}>
      <ol className="space-y-4">
        {fields.map((field, index) => (
          <SetRow
            key={field.id}
            form={form}
            index={index}
            isWarmup={isWarmup}
            canRemove={fields.length > 1}
            onRemove={() => remove(index)}
          />
        ))}
      </ol>

      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 w-full text-base"
        onClick={addRow}
      >
        <PlusIcon aria-hidden />
        {t('builder.setEditor.addSet')}
      </Button>

      <Controller
        control={form.control}
        name="onlyThisWeek"
        render={({ field }) => (
          <div className="flex min-h-11 items-start gap-3 py-2">
            <Checkbox
              id={onlyThisWeekId}
              className="mt-1"
              checked={field.value}
              onCheckedChange={(checked) => field.onChange(checked === true)}
            />
            <label htmlFor={onlyThisWeekId} className="space-y-0.5">
              <span className="block text-base">
                {t('builder.setEditor.onlyThisWeek')}
              </span>
              <span className="block text-sm text-muted-foreground">
                {t('builder.setEditor.onlyThisWeekHelp', {
                  week,
                  next: week + 1,
                })}
              </span>
            </label>
          </div>
        )}
      />

      {save.isError ? (
        <FormError>{t(builderErrorKey(save.error))}</FormError>
      ) : null}

      <DialogFooter>
        <DialogClose asChild>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 text-base"
          >
            {t('builder.cancel')}
          </Button>
        </DialogClose>
        <Button
          type="submit"
          size="lg"
          className="h-11 text-base"
          disabled={save.isPending}
        >
          {t(save.isPending ? 'builder.saving' : 'builder.save')}
        </Button>
      </DialogFooter>
    </form>
  )
}

function SetRow({
  form,
  index,
  isWarmup,
  canRemove,
  onRemove,
}: {
  form: UseFormReturn<SetFormValues, unknown, SetFormOutput>
  index: number
  isWarmup: boolean
  canRemove: boolean
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const fieldError = useFieldError()
  const perSideId = useId()
  const rowErrors = form.formState.errors.sets?.[index]
  const effort = useWatch({
    control: form.control,
    name: `sets.${index}.effort`,
  })
  const setNumber = index + 1

  const reps = form.register(`sets.${index}.reps`, {
    // "8/10 x lado" also ticks the per-side box.
    onChange: (event: { target: { value: string } }) => {
      if (parseReps(event.target.value)?.perSide) {
        form.setValue(`sets.${index}.perSide`, true)
      }
    },
  })

  return (
    <li>
      <fieldset className="space-y-3 rounded-lg border bg-card p-3">
        <legend className="sr-only">
          {t('builder.setEditor.setNumber', { number: setNumber })}
        </legend>
        <div className="flex items-center justify-between gap-2">
          <span aria-hidden className="font-semibold">
            {t('builder.setEditor.setNumber', { number: setNumber })}
          </span>
          <IconButton
            label={t('builder.setEditor.removeSet', { number: setNumber })}
            disabled={!canRemove}
            onClick={onRemove}
          >
            <Trash2Icon className="size-5" aria-hidden />
          </IconButton>
        </div>

        <TextField
          label={t('builder.setEditor.reps')}
          placeholder={t('builder.setEditor.repsPlaceholder')}
          autoComplete="off"
          {...reps}
          error={fieldError(rowErrors?.reps)}
        />

        <Controller
          control={form.control}
          name={`sets.${index}.perSide`}
          render={({ field }) => (
            <div className="flex h-11 items-center gap-3">
              <Checkbox
                id={perSideId}
                checked={field.value}
                onCheckedChange={(checked) => field.onChange(checked === true)}
              />
              <label htmlFor={perSideId} className="text-base">
                {t('builder.setEditor.perSide')}
              </label>
            </div>
          )}
        />

        {isWarmup ? (
          <p className="text-sm text-muted-foreground">
            {t('builder.setEditor.warmupNoEffort')}
          </p>
        ) : (
          <>
            <EffortSelect control={form.control} index={index} />
            {effort === 'rir' ? (
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  label={t('builder.setEditor.rirMin')}
                  inputMode="numeric"
                  autoComplete="off"
                  {...form.register(`sets.${index}.rirMin`)}
                  error={fieldError(rowErrors?.rirMin)}
                />
                <TextField
                  label={t('builder.setEditor.rirMax')}
                  inputMode="numeric"
                  autoComplete="off"
                  {...form.register(`sets.${index}.rirMax`)}
                  error={fieldError(rowErrors?.rirMax)}
                />
              </div>
            ) : null}
            {effort !== 'none' ? (
              <TechniqueSelect control={form.control} index={index} />
            ) : null}
          </>
        )}

        <TextField
          label={t('builder.setEditor.notes')}
          autoComplete="off"
          {...form.register(`sets.${index}.notes`)}
        />
      </fieldset>
    </li>
  )
}

const EFFORT_LABELS = {
  none: 'builder.setEditor.effortNone',
  rir: 'builder.setEditor.effortRir',
  failure: 'builder.setEditor.effortFailure',
} as const satisfies Record<SetRowValues['effort'], string>

const TECHNIQUE_OPTION_LABELS = {
  none: 'builder.setEditor.techniqueNone',
  myo_reps: 'builder.setEditor.techniques.myo_reps',
  rest_pause: 'builder.setEditor.techniques.rest_pause',
  drop_set: 'builder.setEditor.techniques.drop_set',
  partials: 'builder.setEditor.techniques.partials',
} as const satisfies Record<SetRowValues['technique'], string>

function EffortSelect({
  control,
  index,
}: {
  control: Control<SetFormValues, unknown, SetFormOutput>
  index: number
}) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {t('builder.setEditor.effort')}
      </label>
      <Controller
        control={control}
        name={`sets.${index}.effort`}
        render={({ field }) => (
          <Select value={field.value} onValueChange={field.onChange}>
            <SelectTrigger
              id={id}
              className="h-11 w-full text-base data-[size=default]:h-11"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {EFFORTS.map((value) => (
                <SelectItem
                  key={value}
                  value={value}
                  className="min-h-11 text-base"
                >
                  {t(EFFORT_LABELS[value])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      />
    </div>
  )
}

function TechniqueSelect({
  control,
  index,
}: {
  control: Control<SetFormValues, unknown, SetFormOutput>
  index: number
}) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {t('builder.setEditor.technique')}
      </label>
      <Controller
        control={control}
        name={`sets.${index}.technique`}
        render={({ field }) => (
          <Select value={field.value} onValueChange={field.onChange}>
            <SelectTrigger
              id={id}
              className="h-11 w-full text-base data-[size=default]:h-11"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {(['none', ...TECHNIQUES] as const).map((value) => (
                <SelectItem
                  key={value}
                  value={value}
                  className="min-h-11 text-base"
                >
                  {t(TECHNIQUE_OPTION_LABELS[value])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      />
    </div>
  )
}
