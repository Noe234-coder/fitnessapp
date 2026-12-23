import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ListOrderedIcon,
  PlusIcon,
} from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { TrainerPage } from '@/components/trainer-page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { FormError, TextField } from '@/features/auth/form-fields'
import { cn } from '@/lib/utils'

import { sortByPosition } from './category-order'
import { visibleExercises } from './exercise-search'
import { ExerciseDialog } from './exercise-form'
import {
  setExerciseArchived,
  useCategories,
  useExercises,
  useLibraryMutation,
  type Exercise,
  type MovementCategory,
} from './library-api'
import { libraryErrorKey } from './library-errors'

/** The value of the category filter that shows every category. */
const ALL_CATEGORIES = 'all'

/**
 * The trainer's exercise library (`/trainer/exercises`): search, filter by
 * category, add and edit in a dialog, archive and restore. Exercises are
 * never deleted from here.
 */
export function ExercisesPage() {
  const { t } = useTranslation()
  const categories = useCategories()
  // Which exercise the dialog edits; null adds one. Kept while the dialog
  // closes, so its title does not change during the closing animation.
  const [editing, setEditing] = useState<Exercise | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  function openDialog(exercise: Exercise | null) {
    setEditing(exercise)
    setDialogOpen(true)
  }

  return (
    <TrainerPage
      title={t('library.title')}
      backTo="/"
      action={
        <Button
          size="lg"
          className="h-11 text-base"
          onClick={() => openDialog(null)}
        >
          <PlusIcon aria-hidden />
          {t('library.exercises.add')}
        </Button>
      }
    >
      <Button
        asChild
        variant="outline"
        size="lg"
        className="h-11 w-full text-base"
      >
        <Link to="/trainer/exercises/categories">
          <ListOrderedIcon aria-hidden />
          {t('library.exercises.manageCategories')}
        </Link>
      </Button>
      <ExerciseLibrary onEdit={openDialog} />
      <ExerciseDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        exercise={editing}
        categories={categories.data ?? []}
      />
    </TrainerPage>
  )
}

function ExerciseLibrary({ onEdit }: { onEdit: (exercise: Exercise) => void }) {
  const { t } = useTranslation()
  const exercises = useExercises()
  const categories = useCategories()
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState(ALL_CATEGORIES)
  const [showArchived, setShowArchived] = useState(false)
  const filterId = useId()
  const archivedId = useId()

  const archive = useLibraryMutation(setExerciseArchived)

  const visible = useMemo(
    () =>
      visibleExercises(exercises.data ?? [], {
        query,
        categoryId: categoryFilter === ALL_CATEGORIES ? null : categoryFilter,
        showArchived,
      }),
    [exercises.data, query, categoryFilter, showArchived],
  )

  if (exercises.isPending || categories.isPending) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t('auth.loading')}
      </p>
    )
  }
  if (exercises.isError || categories.isError) {
    return (
      <div className="space-y-3">
        <FormError>{t('library.loadError')}</FormError>
        <Button
          variant="outline"
          size="lg"
          className="h-11 w-full text-base"
          onClick={() => {
            void exercises.refetch()
            void categories.refetch()
          }}
        >
          {t('library.retry')}
        </Button>
      </div>
    )
  }

  const categoryById = new Map(categories.data.map((row) => [row.id, row]))

  return (
    <section className="space-y-4">
      <TextField
        label={t('library.exercises.search')}
        type="search"
        name="exercise-search"
        autoComplete="off"
        enterKeyHint="search"
        placeholder={t('library.exercises.searchPlaceholder')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="space-y-1.5">
        <label htmlFor={filterId} className="text-sm font-medium">
          {t('library.exercises.categoryFilter')}
        </label>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger
            id={filterId}
            className="h-11 w-full text-base data-[size=default]:h-11"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value={ALL_CATEGORIES} className="min-h-11 text-base">
              {t('library.exercises.allCategories')}
            </SelectItem>
            {sortByPosition(categories.data).map((row) => (
              <SelectItem
                key={row.id}
                value={row.id}
                className="min-h-11 text-base"
              >
                {row.archived_at === null
                  ? row.name
                  : t('library.exerciseForm.archivedCategory', {
                      name: row.name,
                    })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex h-11 items-center gap-3">
        <Checkbox
          id={archivedId}
          checked={showArchived}
          onCheckedChange={(checked) => setShowArchived(checked === true)}
        />
        <label htmlFor={archivedId} className="text-base">
          {t('library.exercises.showArchived')}
        </label>
      </div>

      {archive.isError ? (
        <FormError>{t(libraryErrorKey(archive.error))}</FormError>
      ) : null}

      {exercises.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('library.exercises.empty')}
        </p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('library.exercises.noResults')}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {visible.map((exercise) => (
            <ExerciseRow
              key={exercise.id}
              exercise={exercise}
              category={
                exercise.movement_category_id === null
                  ? null
                  : (categoryById.get(exercise.movement_category_id) ?? null)
              }
              busy={archive.isPending}
              onEdit={() => onEdit(exercise)}
              onToggleArchived={() =>
                archive.mutate({
                  id: exercise.id,
                  archived: exercise.archived_at === null,
                })
              }
            />
          ))}
        </ul>
      )}
    </section>
  )
}

function ExerciseRow({
  exercise,
  category,
  busy,
  onEdit,
  onToggleArchived,
}: {
  exercise: Exercise
  category: MovementCategory | null
  busy: boolean
  onEdit: () => void
  onToggleArchived: () => void
}) {
  const { t } = useTranslation()
  const archived = exercise.archived_at !== null

  return (
    <li className="flex items-center gap-1 pr-1">
      <button
        type="button"
        aria-label={t('library.exercises.edit', { name: exercise.name })}
        className="flex min-h-14 flex-1 flex-col items-start justify-center gap-1 rounded-lg px-4 py-2 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={onEdit}
      >
        <span
          className={cn(
            'font-medium break-words',
            archived ? 'text-muted-foreground' : null,
          )}
        >
          {exercise.name}
        </span>
        <span className="flex flex-wrap gap-1.5">
          <Badge variant={category ? 'secondary' : 'outline'}>
            {category ? category.name : t('library.exercises.uncategorised')}
          </Badge>
          {archived ? (
            <Badge variant="destructive">{t('library.archived')}</Badge>
          ) : null}
        </span>
      </button>
      <Button
        variant="ghost"
        size="icon"
        className="size-11"
        disabled={busy}
        aria-label={t(
          archived
            ? 'library.exercises.unarchiveNamed'
            : 'library.exercises.archiveNamed',
          { name: exercise.name },
        )}
        onClick={onToggleArchived}
      >
        {archived ? (
          <ArchiveRestoreIcon className="size-5" aria-hidden />
        ) : (
          <ArchiveIcon className="size-5" aria-hidden />
        )}
      </Button>
    </li>
  )
}
