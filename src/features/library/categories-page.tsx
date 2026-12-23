import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  PencilIcon,
} from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { TrainerPage } from '@/components/trainer-page'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FormError, TextField } from '@/features/auth/form-fields'

import { moveUpdates, nextPosition, sortByPosition } from './category-order'
import {
  createCategory,
  renameCategory,
  setCategoryArchived,
  setCategoryPositions,
  useCategories,
  useLibraryMutation,
  useTrainerId,
  type MovementCategory,
} from './library-api'
import { libraryErrorKey, type LibraryErrorKey } from './library-errors'
import {
  NAME_MAX_LENGTH,
  parseLibraryName,
  type NameError,
} from './library-validation'

/**
 * The trainer's movement categories (`/trainer/exercises/categories`): add,
 * rename, reorder with up/down, archive and restore. Never deleted.
 */
export function CategoriesPage() {
  const { t } = useTranslation()
  return (
    <TrainerPage
      title={t('library.categoriesTitle')}
      backTo="/trainer/exercises"
    >
      <p className="text-muted-foreground">
        {t('library.categories.description')}
      </p>
      <CategoryManager />
    </TrainerPage>
  )
}

function useNameError() {
  const { t } = useTranslation()
  return (error: NameError | null) =>
    error === 'required'
      ? t('library.nameRequired')
      : error === 'tooLong'
        ? t('library.nameTooLong', { max: NAME_MAX_LENGTH })
        : null
}

function CategoryManager() {
  const { t } = useTranslation()
  const categories = useCategories()
  const [renaming, setRenaming] = useState<MovementCategory | null>(null)
  const [renameOpen, setRenameOpen] = useState(false)
  // The error of the last list action (move, archive, restore).
  const [actionError, setActionError] = useState<LibraryErrorKey | null>(null)

  const move = useLibraryMutation(setCategoryPositions)
  const archive = useLibraryMutation(setCategoryArchived)
  const busy = move.isPending || archive.isPending

  const callbacks = {
    onSuccess: () => setActionError(null),
    onError: (error: unknown) => setActionError(libraryErrorKey(error)),
  }

  if (categories.isPending) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t('auth.loading')}
      </p>
    )
  }
  if (categories.isError) {
    return (
      <div className="space-y-3">
        <FormError>{t('library.loadError')}</FormError>
        <Button
          variant="outline"
          size="lg"
          className="h-11 w-full text-base"
          onClick={() => void categories.refetch()}
        >
          {t('library.retry')}
        </Button>
      </div>
    )
  }

  const all = categories.data
  const active = sortByPosition(all.filter((row) => row.archived_at === null))
  const archived = all
    .filter((row) => row.archived_at !== null)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))

  function moveRow(index: number, direction: -1 | 1) {
    const updates = moveUpdates(active, index, direction)
    if (updates.length > 0) move.mutate(updates, callbacks)
  }

  return (
    <div className="space-y-6">
      <AddCategoryForm position={nextPosition(all)} />

      {actionError ? <FormError>{t(actionError)}</FormError> : null}

      {active.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('library.categories.empty')}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {active.map((category, index) => (
            <li
              key={category.id}
              className="flex min-h-14 items-center gap-1 py-1.5 pr-1 pl-4"
            >
              <span className="min-w-0 flex-1 font-medium break-words">
                {category.name}
              </span>
              <IconButton
                label={t('library.categories.moveUp', { name: category.name })}
                disabled={busy || index === 0}
                onClick={() => moveRow(index, -1)}
              >
                <ArrowUpIcon className="size-5" aria-hidden />
              </IconButton>
              <IconButton
                label={t('library.categories.moveDown', {
                  name: category.name,
                })}
                disabled={busy || index === active.length - 1}
                onClick={() => moveRow(index, 1)}
              >
                <ArrowDownIcon className="size-5" aria-hidden />
              </IconButton>
              <IconButton
                label={t('library.categories.renameNamed', {
                  name: category.name,
                })}
                onClick={() => {
                  setRenaming(category)
                  setRenameOpen(true)
                }}
              >
                <PencilIcon className="size-5" aria-hidden />
              </IconButton>
              <IconButton
                label={t('library.categories.archiveNamed', {
                  name: category.name,
                })}
                disabled={busy}
                onClick={() =>
                  archive.mutate({ id: category.id, archived: true }, callbacks)
                }
              >
                <ArchiveIcon className="size-5" aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">
            {t('library.categories.archivedTitle')}
          </h2>
          <ul className="divide-y rounded-lg border bg-card">
            {archived.map((category) => (
              <li
                key={category.id}
                className="flex min-h-14 items-center gap-1 py-1.5 pr-1 pl-4"
              >
                <span className="min-w-0 flex-1 break-words text-muted-foreground">
                  {category.name}
                </span>
                <IconButton
                  label={t('library.categories.unarchiveNamed', {
                    name: category.name,
                  })}
                  disabled={busy}
                  onClick={() =>
                    // Restored at the end of the active list.
                    archive.mutate(
                      {
                        id: category.id,
                        archived: false,
                        position: nextPosition(all),
                      },
                      callbacks,
                    )
                  }
                >
                  <ArchiveRestoreIcon className="size-5" aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <RenameDialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        category={renaming}
      />
    </div>
  )
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-11"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

function AddCategoryForm({ position }: { position: number }) {
  const { t } = useTranslation()
  const nameError = useNameError()
  const trainerId = useTrainerId()
  const [name, setName] = useState('')
  const [error, setError] = useState<NameError | null>(null)
  const create = useLibraryMutation(createCategory)

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseLibraryName(name)
    if ('error' in parsed) {
      setError(parsed.error)
      return
    }
    setError(null)
    create.mutate(
      { trainerId, name: parsed.name, position },
      { onSuccess: () => setName('') },
    )
  }

  return (
    <form noValidate className="space-y-3" onSubmit={submit}>
      <TextField
        label={t('library.categories.newName')}
        name="category-name"
        autoComplete="off"
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={nameError(error)}
      />
      {create.isError ? (
        <FormError>{t(libraryErrorKey(create.error))}</FormError>
      ) : null}
      <Button
        type="submit"
        size="lg"
        className="h-11 w-full text-base"
        disabled={create.isPending}
      >
        {t(
          create.isPending
            ? 'library.categories.adding'
            : 'library.categories.add',
        )}
      </Button>
    </form>
  )
}

function RenameDialog({
  open,
  onOpenChange,
  category,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  category: MovementCategory | null
}) {
  const { t } = useTranslation()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="text-lg">
            {t('library.categories.renameTitle')}
          </DialogTitle>
        </DialogHeader>
        {category ? (
          <RenameForm
            key={category.id}
            category={category}
            onSaved={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function RenameForm({
  category,
  onSaved,
}: {
  category: MovementCategory
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const nameError = useNameError()
  const [name, setName] = useState(category.name)
  const [error, setError] = useState<NameError | null>(null)
  const rename = useLibraryMutation(renameCategory)

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseLibraryName(name)
    if ('error' in parsed) {
      setError(parsed.error)
      return
    }
    setError(null)
    rename.mutate(
      { id: category.id, name: parsed.name },
      { onSuccess: onSaved },
    )
  }

  return (
    <form noValidate className="space-y-4" onSubmit={submit}>
      <TextField
        label={t('library.categories.name')}
        name="category-name"
        autoComplete="off"
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={nameError(error)}
      />
      {rename.isError ? (
        <FormError>{t(libraryErrorKey(rename.error))}</FormError>
      ) : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 text-base"
          >
            {t('library.cancel')}
          </Button>
        </DialogClose>
        <Button
          type="submit"
          size="lg"
          className="h-11 text-base"
          disabled={rename.isPending}
        >
          {t(rename.isPending ? 'library.saving' : 'library.save')}
        </Button>
      </DialogFooter>
    </form>
  )
}
