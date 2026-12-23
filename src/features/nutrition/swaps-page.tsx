import { ArchiveIcon, ArchiveRestoreIcon, PlusIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { TrainerPage } from '@/components/trainer-page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { FormError } from '@/features/auth/form-fields'
import { IconButton, LoadError, Loading } from '@/features/builder/builder-ui'
import { cn } from '@/lib/utils'

import { formatFactor } from './format'
import {
  setSwapArchived,
  useFoods,
  useNutritionMutation,
  useSwaps,
  type Swap,
} from './nutrition-api'
import { nutritionErrorKey } from './nutrition-errors'
import { SwapDialog } from './swap-dialog'
import { GROUP_LABELS, groupSwaps, NUTRIENT_GROUPS } from './swap-form'

/**
 * The trainer's swap table (`/trainer/foods/swaps`), shared by all his
 * athletes (D10): grouped by nutrient group; add, edit, archive, restore.
 */
export function SwapsPage() {
  const { t } = useTranslation()
  const foods = useFoods()
  const swaps = useSwaps()
  const [editing, setEditing] = useState<Swap | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  function openDialog(swap: Swap | null) {
    setEditing(swap)
    setDialogOpen(true)
  }

  return (
    <TrainerPage
      title={t('nutrition.swaps.title')}
      backTo="/trainer/foods"
      action={
        <Button
          size="lg"
          className="h-11 text-base"
          disabled={!foods.isSuccess}
          onClick={() => openDialog(null)}
        >
          <PlusIcon aria-hidden />
          {t('nutrition.swaps.add')}
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">
        {t('nutrition.swaps.intro')}
      </p>
      {swaps.isPending || foods.isPending ? (
        <Loading />
      ) : swaps.isError || foods.isError ? (
        <LoadError
          message={t('nutrition.swaps.loadError')}
          onRetry={() => {
            void swaps.refetch()
            void foods.refetch()
          }}
        />
      ) : (
        <>
          <SwapTable swaps={swaps.data} onEdit={openDialog} />
          <SwapDialog
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            swap={editing}
            foods={foods.data}
          />
        </>
      )}
    </TrainerPage>
  )
}

function SwapTable({
  swaps,
  onEdit,
}: {
  swaps: Swap[]
  onEdit: (swap: Swap) => void
}) {
  const { t } = useTranslation()
  const archivedId = useId()
  const [showArchived, setShowArchived] = useState(false)
  const archive = useNutritionMutation(setSwapArchived)
  const grouped = groupSwaps(
    swaps.filter((swap) => showArchived || swap.archived_at === null),
  )

  return (
    <div className="space-y-6">
      <div className="flex h-11 items-center gap-3">
        <Checkbox
          id={archivedId}
          checked={showArchived}
          onCheckedChange={(checked) => setShowArchived(checked === true)}
        />
        <label htmlFor={archivedId} className="text-base">
          {t('nutrition.swaps.showArchived')}
        </label>
      </div>
      {archive.isError ? (
        <FormError>{t(nutritionErrorKey(archive.error))}</FormError>
      ) : null}
      {swaps.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('nutrition.swaps.empty')}
        </p>
      ) : (
        NUTRIENT_GROUPS.map((group) => (
          <section key={group} className="space-y-2">
            <h2 className="text-xl font-semibold">{t(GROUP_LABELS[group])}</h2>
            {grouped[group].length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t('nutrition.swaps.groupEmpty')}
              </p>
            ) : (
              <ul className="divide-y rounded-lg border bg-card">
                {grouped[group].map((swap) => (
                  <SwapRow
                    key={swap.id}
                    swap={swap}
                    busy={archive.isPending}
                    onEdit={() => onEdit(swap)}
                    onToggleArchived={() =>
                      archive.mutate({
                        id: swap.id,
                        archived: swap.archived_at === null,
                      })
                    }
                  />
                ))}
              </ul>
            )}
          </section>
        ))
      )}
    </div>
  )
}

function SwapRow({
  swap,
  busy,
  onEdit,
  onToggleArchived,
}: {
  swap: Swap
  busy: boolean
  onEdit: () => void
  onToggleArchived: () => void
}) {
  const { t, i18n } = useTranslation()
  const archived = swap.archived_at !== null
  const names = { from: swap.from_food.name, to: swap.to_food.name }

  return (
    <li className="flex items-center gap-1 pr-1">
      <button
        type="button"
        aria-label={t('nutrition.swaps.edit', names)}
        className="flex min-h-14 flex-1 flex-col items-start justify-center gap-1 rounded-lg px-4 py-2 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={onEdit}
      >
        <span
          className={cn(
            'font-medium break-words',
            archived ? 'text-muted-foreground' : null,
          )}
        >
          {t('nutrition.swaps.pair', names)}{' '}
          <span className="whitespace-nowrap">
            {formatFactor(swap.factor, swap.factor_max, i18n.language)}
          </span>
        </span>
        {swap.note ? (
          <span className="text-sm whitespace-pre-line text-muted-foreground">
            {swap.note}
          </span>
        ) : null}
        {archived ? (
          <Badge variant="destructive">{t('nutrition.archived')}</Badge>
        ) : null}
      </button>
      <IconButton
        label={t(
          archived
            ? 'nutrition.swaps.unarchiveNamed'
            : 'nutrition.swaps.archiveNamed',
          names,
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
