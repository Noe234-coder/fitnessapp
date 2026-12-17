import {
  ArrowDownIcon,
  ArrowUpIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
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
import { ConfirmDialog, IconButton } from '@/features/builder/builder-ui'
import { useNameError } from '@/features/builder/use-name-error'
import { nextPosition } from '@/features/library/category-order'
import {
  parseLibraryName,
  type NameError,
} from '@/features/library/library-validation'

import { DAY_TYPE_KEYS, DAY_TYPES, isDayType, type DayType } from './day-types'
import { MacroLine } from './macro-text'
import { mealTarget, optionMacros } from './macros'
import {
  addOption,
  deleteMeal,
  moveMeal,
  updateMeal,
  useNutritionMutation,
  type Meal,
  type Owner,
} from './nutrition-api'
import { nutritionErrorKey } from './nutrition-errors'
import { OptionCard } from './option-card'
import { DayTypeBadge } from './plan-status'

/**
 * One meal of a plan: its name, day type, notes and target (option 1's
 * macros, D9), then its options. `siblings` and `index` place it among the
 * plan's meals for up/down.
 */
export function MealSection({
  meal,
  owner,
  siblings,
  index,
}: {
  meal: Meal
  owner: Owner
  siblings: readonly Meal[]
  index: number
}) {
  const { t } = useTranslation()
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const move = useNutritionMutation(moveMeal)
  const add = useNutritionMutation(addOption)
  const remove = useNutritionMutation(deleteMeal)
  const options = meal.meal_options
  const first = options[0] ?? null
  const firstMacros = first ? optionMacros(first.meal_option_items) : null

  return (
    <section className="space-y-3 rounded-xl border p-3">
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1 space-y-1 pt-2">
          <h3 className="text-xl font-semibold break-words">{meal.name}</h3>
          <DayTypeBadge dayType={meal.day_type} />
        </div>
        <IconButton
          label={t('nutrition.meals.moveUp', { name: meal.name })}
          disabled={move.isPending || index === 0}
          onClick={() => move.mutate({ rows: siblings, index, direction: -1 })}
        >
          <ArrowUpIcon className="size-5" aria-hidden />
        </IconButton>
        <IconButton
          label={t('nutrition.meals.moveDown', { name: meal.name })}
          disabled={move.isPending || index === siblings.length - 1}
          onClick={() => move.mutate({ rows: siblings, index, direction: 1 })}
        >
          <ArrowDownIcon className="size-5" aria-hidden />
        </IconButton>
        <IconButton
          label={t('nutrition.meals.editNamed', { name: meal.name })}
          onClick={() => setEditOpen(true)}
        >
          <PencilIcon className="size-5" aria-hidden />
        </IconButton>
        <IconButton
          label={t('nutrition.meals.deleteNamed', { name: meal.name })}
          onClick={() => setDeleteOpen(true)}
        >
          <Trash2Icon className="size-5" aria-hidden />
        </IconButton>
      </div>

      <p className="text-sm">
        <span className="text-muted-foreground">
          {t('nutrition.meals.target')}{' '}
        </span>
        <MacroLine macros={mealTarget(meal)} className="font-medium" />
      </p>
      {meal.notes ? (
        <p className="text-sm whitespace-pre-line text-muted-foreground">
          {meal.notes}
        </p>
      ) : null}
      {move.isError ? (
        <FormError>{t(nutritionErrorKey(move.error))}</FormError>
      ) : null}

      {options.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('nutrition.options.empty')}
        </p>
      ) : (
        <ol className="space-y-3">
          {options.map((option, optionIndex) => (
            <OptionCard
              key={option.id}
              option={option}
              owner={owner}
              number={optionIndex + 1}
              firstMacros={optionIndex === 0 ? null : firstMacros}
              siblings={options}
              index={optionIndex}
            />
          ))}
        </ol>
      )}

      {add.isError ? (
        <FormError>{t(nutritionErrorKey(add.error))}</FormError>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 w-full text-base"
        disabled={add.isPending}
        onClick={() =>
          add.mutate({
            meal: { ...owner, id: meal.id },
            position: nextPosition(options),
          })
        }
      >
        <PlusIcon aria-hidden />
        {t('nutrition.options.add')}
      </Button>

      <MealDialog open={editOpen} onOpenChange={setEditOpen} meal={meal} />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t('nutrition.meals.deleteTitle', { name: meal.name })}
        description={t('nutrition.meals.deleteDescription')}
        confirmLabel={t('nutrition.delete')}
        errorKey={nutritionErrorKey}
        onConfirm={() => remove.mutateAsync(meal.id)}
      />
    </section>
  )
}

/** The day type select of the meal forms. */
export function DayTypeSelect({
  value,
  onChange,
}: {
  value: DayType
  onChange: (value: DayType) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {t('nutrition.meals.dayType')}
      </label>
      <Select
        value={value}
        onValueChange={(next) => {
          if (isDayType(next)) onChange(next)
        }}
      >
        <SelectTrigger
          id={id}
          className="h-11 w-full text-base data-[size=default]:h-11"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {DAY_TYPES.map((dayType) => (
            <SelectItem
              key={dayType}
              value={dayType}
              className="min-h-11 text-base"
            >
              {t(DAY_TYPE_KEYS[dayType])}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function MealDialog({
  open,
  onOpenChange,
  meal,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  meal: Meal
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
            {t('nutrition.meals.editTitle')}
          </DialogTitle>
          <DialogDescription>
            {t('nutrition.meals.editDescription')}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <MealForm meal={meal} onSaved={() => onOpenChange(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function MealForm({ meal, onSaved }: { meal: Meal; onSaved: () => void }) {
  const { t } = useTranslation()
  const nameError = useNameError()
  const notesId = useId()
  const [name, setName] = useState(meal.name)
  const [dayType, setDayType] = useState<DayType>(
    isDayType(meal.day_type) ? meal.day_type : 'all',
  )
  const [notes, setNotes] = useState(meal.notes ?? '')
  const [error, setError] = useState<NameError | null>(null)
  const save = useNutritionMutation(updateMeal)

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseLibraryName(name)
    if ('error' in parsed) {
      setError(parsed.error)
      return
    }
    setError(null)
    const trimmed = notes.trim()
    save.mutate(
      {
        id: meal.id,
        name: parsed.name,
        dayType,
        notes: trimmed === '' ? null : trimmed,
      },
      { onSuccess: onSaved },
    )
  }

  return (
    <form noValidate className="space-y-4" onSubmit={submit}>
      <TextField
        label={t('nutrition.meals.name')}
        autoComplete="off"
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={nameError(error)}
      />
      <DayTypeSelect value={dayType} onChange={setDayType} />
      <div className="space-y-1.5">
        <label htmlFor={notesId} className="text-sm font-medium">
          {t('nutrition.notes')}
        </label>
        <Textarea
          id={notesId}
          rows={3}
          placeholder={t('nutrition.meals.notesPlaceholder')}
          className="min-h-20 text-base md:text-base"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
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
