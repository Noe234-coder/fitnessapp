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

import { sortByPosition } from './category-order'
import {
  createExercise,
  updateExercise,
  useLibraryMutation,
  useTrainerId,
  type Exercise,
  type ExerciseInput,
  type MovementCategory,
} from './library-api'
import { libraryErrorKey } from './library-errors'
import {
  NAME_MAX_LENGTH,
  parseExerciseForm,
  type ExerciseFormErrors,
} from './library-validation'

/** Radix Select items can't have an empty value: this one means "none". */
const NO_CATEGORY = 'none'

/**
 * The add/edit exercise dialog. `exercise` null adds a new exercise. The
 * form is mounted only while the dialog is open, so it starts from the
 * exercise's values every time.
 */
export function ExerciseDialog({
  open,
  onOpenChange,
  exercise,
  categories,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  exercise: Exercise | null
  categories: MovementCategory[]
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
              exercise
                ? 'library.exerciseForm.editTitle'
                : 'library.exerciseForm.addTitle',
            )}
          </DialogTitle>
          <DialogDescription>
            {t('library.exerciseForm.description')}
          </DialogDescription>
        </DialogHeader>
        <ExerciseForm
          key={exercise?.id ?? 'new'}
          exercise={exercise}
          categories={categories}
          onSaved={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

const noErrors: ExerciseFormErrors = { name: null, videoUrl: null }

function ExerciseForm({
  exercise,
  categories,
  onSaved,
}: {
  exercise: Exercise | null
  categories: MovementCategory[]
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const trainerId = useTrainerId()
  const notesId = useId()
  const categoryId = useId()
  const [name, setName] = useState(exercise?.name ?? '')
  const [category, setCategory] = useState(
    exercise?.movement_category_id ?? NO_CATEGORY,
  )
  const [techniqueNotes, setTechniqueNotes] = useState(
    exercise?.technique_notes ?? '',
  )
  const [videoUrl, setVideoUrl] = useState(exercise?.video_url ?? '')
  const [errors, setErrors] = useState<ExerciseFormErrors>(noErrors)

  const save = useLibraryMutation((input: ExerciseInput) =>
    exercise
      ? updateExercise({ id: exercise.id, exercise: input })
      : createExercise({ trainerId, exercise: input }),
  )

  // Active categories, plus the exercise's own one if it has been archived
  // since, so that saving does not drop it.
  const options = sortByPosition(
    categories.filter((row) => row.archived_at === null || row.id === category),
  )

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseExerciseForm({
      name,
      categoryId: category === NO_CATEGORY ? null : category,
      techniqueNotes,
      videoUrl,
    })
    if ('errors' in parsed) {
      setErrors(parsed.errors)
      return
    }
    setErrors(noErrors)
    save.mutate(parsed.exercise, { onSuccess: onSaved })
  }

  return (
    <form noValidate className="space-y-4" onSubmit={submit}>
      <TextField
        label={t('library.exerciseForm.name')}
        name="exercise-name"
        autoComplete="off"
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={
          errors.name === 'required'
            ? t('library.nameRequired')
            : errors.name === 'tooLong'
              ? t('library.nameTooLong', { max: NAME_MAX_LENGTH })
              : null
        }
      />
      <div className="space-y-1.5">
        <label htmlFor={categoryId} className="text-sm font-medium">
          {t('library.exerciseForm.category')}
        </label>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger
            id={categoryId}
            className="h-11 w-full text-base data-[size=default]:h-11"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value={NO_CATEGORY} className="min-h-11 text-base">
              {t('library.exerciseForm.noCategory')}
            </SelectItem>
            {options.map((row) => (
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
      <div className="space-y-1.5">
        <label htmlFor={notesId} className="text-sm font-medium">
          {t('library.exerciseForm.techniqueNotes')}
        </label>
        <Textarea
          id={notesId}
          name="technique-notes"
          rows={4}
          className="min-h-24 text-base md:text-base"
          value={techniqueNotes}
          onChange={(event) => setTechniqueNotes(event.target.value)}
        />
      </div>
      <TextField
        label={t('library.exerciseForm.videoUrl')}
        type="url"
        name="video-url"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="https://"
        value={videoUrl}
        onChange={(event) => setVideoUrl(event.target.value)}
        error={
          errors.videoUrl ? t('library.exerciseForm.videoUrlInvalid') : null
        }
      />
      {save.isError ? (
        <FormError>{t(libraryErrorKey(save.error))}</FormError>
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
          disabled={save.isPending}
        >
          {t(save.isPending ? 'library.saving' : 'library.save')}
        </Button>
      </DialogFooter>
    </form>
  )
}
