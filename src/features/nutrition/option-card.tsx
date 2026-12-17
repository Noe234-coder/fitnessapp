import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyPlusIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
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
import { Textarea } from '@/components/ui/textarea'
import { FormError, TextField } from '@/features/auth/form-fields'
import { ConfirmDialog, IconButton } from '@/features/builder/builder-ui'
import { nextPosition } from '@/features/library/category-order'

import { TEXT_MAX_LENGTH } from './form-errors'
import { formatGrams } from './format'
import { ItemDialog } from './item-dialog'
import { DiffLine, MacroLine } from './macro-text'
import { diffMacros, itemGrams, optionMacros, type Macros } from './macros'
import {
  deleteItem,
  deleteOption,
  duplicateOption,
  moveItem,
  moveOption,
  updateOption,
  useNutritionMutation,
  type MealOption,
  type MealOptionItem,
  type Owner,
} from './nutrition-api'
import { nutritionErrorKey } from './nutrition-errors'

/**
 * One option of a meal: its macros (computed from its items), its
 * difference from option 1 (for options 2+), notes, items, and actions.
 */
export function OptionCard({
  option,
  owner,
  number,
  firstMacros,
  siblings,
  index,
}: {
  option: MealOption
  owner: Owner
  /** 1-based, in display order. */
  number: number
  /** Option 1's macros; null on option 1 itself. */
  firstMacros: Macros | null
  siblings: readonly MealOption[]
  index: number
}) {
  const { t } = useTranslation()
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  // Which item the dialog edits; null adds one. Kept while it closes.
  const [editingItem, setEditingItem] = useState<MealOptionItem | null>(null)
  const [itemOpen, setItemOpen] = useState(false)
  const [deletingItem, setDeletingItem] = useState<MealOptionItem | null>(null)
  const [deleteItemOpen, setDeleteItemOpen] = useState(false)
  const move = useNutritionMutation(moveOption)
  const duplicate = useNutritionMutation(duplicateOption)
  const remove = useNutritionMutation(deleteOption)
  const moveRow = useNutritionMutation(moveItem)
  const removeItem = useNutritionMutation(deleteItem)
  const busy = move.isPending || duplicate.isPending || moveRow.isPending
  const listError = move.error ?? duplicate.error ?? moveRow.error

  const name = option.label ?? t('nutrition.options.numbered', { number })
  const macros = optionMacros(option.meal_option_items)

  function openItem(item: MealOptionItem | null) {
    setEditingItem(item)
    setItemOpen(true)
  }

  function clearErrors() {
    move.reset()
    duplicate.reset()
    moveRow.reset()
  }

  return (
    <li className="space-y-2 rounded-lg bg-muted/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="min-w-0 font-semibold break-words">{name}</h4>
        {number === 1 ? (
          <Badge variant="secondary">{t('nutrition.options.target')}</Badge>
        ) : null}
      </div>
      <MacroLine macros={macros} className="block text-sm font-medium" />
      {firstMacros ? (
        <DiffLine
          diff={diffMacros(macros, firstMacros)}
          className="block text-sm text-muted-foreground"
        />
      ) : null}
      {option.notes ? (
        <p className="text-sm whitespace-pre-line text-muted-foreground">
          {option.notes}
        </p>
      ) : null}

      {listError ? (
        <FormError>{t(nutritionErrorKey(listError))}</FormError>
      ) : null}

      {option.meal_option_items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('nutrition.items.empty')}
        </p>
      ) : (
        <ol className="divide-y rounded-md border bg-background">
          {option.meal_option_items.map((item, itemIndex) => (
            <ItemRow
              key={item.id}
              item={item}
              isFirst={itemIndex === 0}
              isLast={itemIndex === option.meal_option_items.length - 1}
              busy={busy}
              onEdit={() => openItem(item)}
              onMove={(direction) => {
                clearErrors()
                moveRow.mutate({
                  rows: option.meal_option_items,
                  index: itemIndex,
                  direction,
                })
              }}
              onDelete={() => {
                setDeletingItem(item)
                setDeleteItemOpen(true)
              }}
            />
          ))}
        </ol>
      )}

      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 w-full text-base"
        onClick={() => openItem(null)}
      >
        <PlusIcon aria-hidden />
        {t('nutrition.items.add')}
      </Button>

      <div className="flex flex-wrap items-center justify-end gap-1">
        <IconButton
          label={t('nutrition.options.duplicateNamed', { name })}
          disabled={busy}
          onClick={() => {
            clearErrors()
            duplicate.mutate(option.id)
          }}
        >
          <CopyPlusIcon className="size-5" aria-hidden />
        </IconButton>
        <IconButton
          label={t('nutrition.options.moveUp', { name })}
          disabled={busy || index === 0}
          onClick={() => {
            clearErrors()
            move.mutate({ rows: siblings, index, direction: -1 })
          }}
        >
          <ArrowUpIcon className="size-5" aria-hidden />
        </IconButton>
        <IconButton
          label={t('nutrition.options.moveDown', { name })}
          disabled={busy || index === siblings.length - 1}
          onClick={() => {
            clearErrors()
            move.mutate({ rows: siblings, index, direction: 1 })
          }}
        >
          <ArrowDownIcon className="size-5" aria-hidden />
        </IconButton>
        <IconButton
          label={t('nutrition.options.editNamed', { name })}
          onClick={() => setEditOpen(true)}
        >
          <PencilIcon className="size-5" aria-hidden />
        </IconButton>
        <IconButton
          label={t('nutrition.options.deleteNamed', { name })}
          onClick={() => setDeleteOpen(true)}
        >
          <Trash2Icon className="size-5" aria-hidden />
        </IconButton>
      </div>
      {duplicate.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t('nutrition.options.duplicating')}
        </p>
      ) : null}

      <OptionDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        option={option}
      />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t('nutrition.options.deleteTitle', { name })}
        description={t('nutrition.options.deleteDescription')}
        confirmLabel={t('nutrition.delete')}
        errorKey={nutritionErrorKey}
        onConfirm={() => remove.mutateAsync(option.id)}
      />
      <ItemDialog
        open={itemOpen}
        onOpenChange={setItemOpen}
        option={{ ...owner, id: option.id }}
        item={editingItem}
        position={nextPosition(option.meal_option_items)}
      />
      {deletingItem ? (
        <ConfirmDialog
          open={deleteItemOpen}
          onOpenChange={setDeleteItemOpen}
          title={t('nutrition.items.deleteTitle', {
            name: deletingItem.food.name,
          })}
          description={t('nutrition.items.deleteDescription')}
          confirmLabel={t('nutrition.delete')}
          errorKey={nutritionErrorKey}
          onConfirm={() => removeItem.mutateAsync(deletingItem.id)}
        />
      ) : null}
    </li>
  )
}

function ItemRow({
  item,
  isFirst,
  isLast,
  busy,
  onEdit,
  onMove,
  onDelete,
}: {
  item: MealOptionItem
  isFirst: boolean
  isLast: boolean
  busy: boolean
  onEdit: () => void
  onMove: (direction: -1 | 1) => void
  onDelete: () => void
}) {
  const { t, i18n } = useTranslation()
  const g = (value: number) => formatGrams(value, i18n.language)
  const food = item.food
  const amount =
    item.amount_unit === 'unit'
      ? t('nutrition.items.unitAmount', {
          amount: g(item.amount),
          unit: food.unit_name ?? t('nutrition.items.unitFallback'),
          grams: g(itemGrams(item)),
        })
      : t('nutrition.items.gramAmount', { amount: g(item.amount) })

  return (
    <li className="flex items-center gap-1 pr-1">
      <button
        type="button"
        aria-label={t('nutrition.items.edit', { name: food.name })}
        className="flex min-h-11 flex-1 flex-col items-start justify-center px-3 py-1.5 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={onEdit}
      >
        <span className="break-words">
          {food.name}
          {food.archived_at !== null ? (
            <span className="text-muted-foreground">
              {' '}
              · {t('nutrition.archived')}
            </span>
          ) : null}
        </span>
        <span className="text-sm text-muted-foreground">{amount}</span>
      </button>
      <IconButton
        label={t('nutrition.items.moveUp', { name: food.name })}
        disabled={busy || isFirst}
        onClick={() => onMove(-1)}
      >
        <ArrowUpIcon className="size-5" aria-hidden />
      </IconButton>
      <IconButton
        label={t('nutrition.items.moveDown', { name: food.name })}
        disabled={busy || isLast}
        onClick={() => onMove(1)}
      >
        <ArrowDownIcon className="size-5" aria-hidden />
      </IconButton>
      <IconButton
        label={t('nutrition.items.deleteNamed', { name: food.name })}
        onClick={onDelete}
      >
        <Trash2Icon className="size-5" aria-hidden />
      </IconButton>
    </li>
  )
}

/** Edits an option's label (optional: blank numbers it) and notes. */
function OptionDialog({
  open,
  onOpenChange,
  option,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  option: MealOption
}) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="text-lg">
            {t('nutrition.options.editTitle')}
          </DialogTitle>
          <DialogDescription>
            {t('nutrition.options.editDescription')}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <OptionForm option={option} onSaved={() => onOpenChange(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function OptionForm({
  option,
  onSaved,
}: {
  option: MealOption
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const notesId = useId()
  const [label, setLabel] = useState(option.label ?? '')
  const [notes, setNotes] = useState(option.notes ?? '')
  const [tooLong, setTooLong] = useState(false)
  const save = useNutritionMutation(updateOption)

  function submit(event: FormEvent) {
    event.preventDefault()
    const trimmed = label.trim()
    if (trimmed.length > TEXT_MAX_LENGTH) {
      setTooLong(true)
      return
    }
    setTooLong(false)
    const trimmedNotes = notes.trim()
    save.mutate(
      {
        id: option.id,
        label: trimmed === '' ? null : trimmed,
        notes: trimmedNotes === '' ? null : trimmedNotes,
      },
      { onSuccess: onSaved },
    )
  }

  return (
    <form noValidate className="space-y-4" onSubmit={submit}>
      <TextField
        label={t('nutrition.options.label')}
        placeholder={t('nutrition.options.labelPlaceholder')}
        autoComplete="off"
        value={label}
        onChange={(event) => setLabel(event.target.value)}
        error={
          tooLong
            ? t('nutrition.form.errors.nameTooLong', { max: TEXT_MAX_LENGTH })
            : null
        }
      />
      <div className="space-y-1.5">
        <label htmlFor={notesId} className="text-sm font-medium">
          {t('nutrition.notes')}
        </label>
        <Textarea
          id={notesId}
          rows={3}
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
