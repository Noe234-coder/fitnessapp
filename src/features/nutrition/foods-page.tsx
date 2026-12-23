import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ArrowLeftRightIcon,
  PlusIcon,
} from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { TrainerPage } from '@/components/trainer-page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { FormError, TextField } from '@/features/auth/form-fields'
import { IconButton, LoadError, Loading } from '@/features/builder/builder-ui'
import { cn } from '@/lib/utils'

import { FoodDialog } from './food-dialog'
import { visibleFoods } from './food-search'
import { formatGrams, formatKcal } from './format'
import { kcal } from './macros'
import {
  setFoodArchived,
  useFoods,
  useNutritionMutation,
  type Food,
} from './nutrition-api'
import { nutritionErrorKey } from './nutrition-errors'

/**
 * The trainer's food library (`/trainer/foods`): search, add and edit in a
 * dialog, archive and restore. Foods are never deleted from here: plans and
 * swaps point at them (on delete restrict).
 */
export function FoodsPage() {
  const { t } = useTranslation()
  // Which food the dialog edits; null adds one. Kept while the dialog
  // closes, so its title does not change during the closing animation.
  const [editing, setEditing] = useState<Food | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  function openDialog(food: Food | null) {
    setEditing(food)
    setDialogOpen(true)
  }

  return (
    <TrainerPage
      title={t('nutrition.foods.title')}
      backTo="/"
      action={
        <Button
          size="lg"
          className="h-11 text-base"
          onClick={() => openDialog(null)}
        >
          <PlusIcon aria-hidden />
          {t('nutrition.foods.add')}
        </Button>
      }
    >
      <Button
        asChild
        variant="outline"
        size="lg"
        className="h-11 w-full text-base"
      >
        <Link to="/trainer/foods/swaps">
          <ArrowLeftRightIcon aria-hidden />
          {t('nutrition.foods.manageSwaps')}
        </Link>
      </Button>
      <FoodLibrary onEdit={openDialog} />
      <FoodDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        food={editing}
      />
    </TrainerPage>
  )
}

function FoodLibrary({ onEdit }: { onEdit: (food: Food) => void }) {
  const { t } = useTranslation()
  const foods = useFoods()
  const [query, setQuery] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const archivedId = useId()
  const archive = useNutritionMutation(setFoodArchived)

  const visible = useMemo(
    () => visibleFoods(foods.data ?? [], { query, showArchived }),
    [foods.data, query, showArchived],
  )

  if (foods.isPending) return <Loading />
  if (foods.isError) {
    return (
      <LoadError
        message={t('nutrition.foods.loadError')}
        onRetry={() => void foods.refetch()}
      />
    )
  }

  return (
    <section className="space-y-4">
      <TextField
        label={t('nutrition.foods.search')}
        type="search"
        name="food-search"
        autoComplete="off"
        enterKeyHint="search"
        placeholder={t('nutrition.foods.searchPlaceholder')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="flex h-11 items-center gap-3">
        <Checkbox
          id={archivedId}
          checked={showArchived}
          onCheckedChange={(checked) => setShowArchived(checked === true)}
        />
        <label htmlFor={archivedId} className="text-base">
          {t('nutrition.foods.showArchived')}
        </label>
      </div>

      {archive.isError ? (
        <FormError>{t(nutritionErrorKey(archive.error))}</FormError>
      ) : null}

      {foods.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('nutrition.foods.empty')}
        </p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('nutrition.foods.noResults')}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {visible.map((food) => (
            <FoodRow
              key={food.id}
              food={food}
              busy={archive.isPending}
              onEdit={() => onEdit(food)}
              onToggleArchived={() =>
                archive.mutate({
                  id: food.id,
                  archived: food.archived_at === null,
                })
              }
            />
          ))}
        </ul>
      )}
    </section>
  )
}

function FoodRow({
  food,
  busy,
  onEdit,
  onToggleArchived,
}: {
  food: Food
  busy: boolean
  onEdit: () => void
  onToggleArchived: () => void
}) {
  const { t, i18n } = useTranslation()
  const archived = food.archived_at !== null
  const g = (value: number) => formatGrams(value, i18n.language)
  const macros = {
    protein: food.protein_g,
    carbs: food.carbs_g,
    fat: food.fat_g,
  }

  return (
    <li className="flex items-center gap-1 pr-1">
      <button
        type="button"
        aria-label={t('nutrition.foods.edit', { name: food.name })}
        className="flex min-h-14 flex-1 flex-col items-start justify-center gap-1 rounded-lg px-4 py-2 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={onEdit}
      >
        <span
          className={cn(
            'font-medium break-words',
            archived ? 'text-muted-foreground' : null,
          )}
        >
          {food.name}
          {food.brand ? (
            <span className="font-normal text-muted-foreground">
              {' '}
              · {food.brand}
            </span>
          ) : null}
        </span>
        <span className="text-sm text-muted-foreground">
          {t('nutrition.foods.per100', {
            protein: g(food.protein_g),
            carbs: g(food.carbs_g),
            fat: g(food.fat_g),
            kcal: formatKcal(kcal(macros), i18n.language),
          })}
        </span>
        <span className="flex flex-wrap gap-1.5">
          {food.unit_name !== null && food.unit_grams !== null ? (
            <Badge variant="secondary">
              {t('nutrition.foods.unit', {
                unit: food.unit_name,
                grams: g(food.unit_grams),
              })}
            </Badge>
          ) : null}
          {archived ? (
            <Badge variant="destructive">{t('nutrition.archived')}</Badge>
          ) : null}
        </span>
      </button>
      <IconButton
        label={t(
          archived
            ? 'nutrition.foods.unarchiveNamed'
            : 'nutrition.foods.archiveNamed',
          { name: food.name },
        )}
        disabled={busy}
        onClick={onToggleArchived}
      >
        {archived ? (
          <ArchiveRestoreIcon className="size-5" aria-hidden />
        ) : (
          <ArchiveIcon className="size-5" aria-hidden />
        )}
      </IconButton>
    </li>
  )
}
