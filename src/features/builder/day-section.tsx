import {
  ArrowDownIcon,
  ArrowUpIcon,
  NotebookPenIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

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
import { nextPosition } from '@/features/library/category-order'
import { visibleExercises } from '@/features/library/exercise-search'
import { useExercises } from '@/features/library/library-api'

import {
  addDayExercise,
  deleteDayExercise,
  deleteTrainingDay,
  moveDayExercise,
  moveTrainingDay,
  renameTrainingDay,
  updateDayExerciseNotes,
  useBuilderMutation,
  type DayExercise,
  type TrainingDay,
} from './builder-api'
import { builderErrorKey } from './builder-errors'
import {
  ConfirmDialog,
  IconButton,
  LoadError,
  Loading,
  NameDialog,
} from './builder-ui'
import {
  effectiveVersion,
  formatEffort,
  formatReps,
  type EffortLabelKey,
} from './prescription'
import { SetEditorDialog } from './set-editor'

type Owner = { trainer_id: string; athlete_id: string | null }

/**
 * One day of a program: its name and actions, and its exercises with the
 * sets in effect for the chosen week. `siblings` and `index` place a training
 * day among the other training days for up/down; the warm-up day has none
 * (it is always shown first, D7).
 */
export function DaySection({
  day,
  owner,
  week,
  siblings,
  index,
}: {
  day: TrainingDay
  owner: Owner
  week: number
  siblings: readonly TrainingDay[] | null
  index: number
}) {
  const { t } = useTranslation()
  const [renameOpen, setRenameOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const rename = useBuilderMutation(renameTrainingDay)
  const remove = useBuilderMutation(deleteTrainingDay)
  const move = useBuilderMutation(moveTrainingDay)
  const moveExercise = useBuilderMutation(moveDayExercise)
  const isWarmup = day.kind === 'warmup'
  const busy = move.isPending || moveExercise.isPending
  const listError = move.error ?? moveExercise.error

  function moveDay(direction: -1 | 1) {
    if (!siblings) return
    moveExercise.reset()
    move.mutate({ days: siblings, index, direction })
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card p-3">
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1 space-y-1 pt-2">
          <h2 className="text-xl font-semibold break-words">{day.name}</h2>
          {isWarmup ? (
            <Badge variant="secondary">{t('builder.days.warmupBadge')}</Badge>
          ) : null}
        </div>
        {siblings ? (
          <>
            <IconButton
              label={t('builder.days.moveUp', { name: day.name })}
              disabled={busy || index === 0}
              onClick={() => moveDay(-1)}
            >
              <ArrowUpIcon className="size-5" aria-hidden />
            </IconButton>
            <IconButton
              label={t('builder.days.moveDown', { name: day.name })}
              disabled={busy || index === siblings.length - 1}
              onClick={() => moveDay(1)}
            >
              <ArrowDownIcon className="size-5" aria-hidden />
            </IconButton>
          </>
        ) : null}
        <IconButton
          label={t('builder.days.renameNamed', { name: day.name })}
          onClick={() => setRenameOpen(true)}
        >
          <PencilIcon className="size-5" aria-hidden />
        </IconButton>
        <IconButton
          label={t('builder.days.deleteNamed', { name: day.name })}
          onClick={() => setDeleteOpen(true)}
        >
          <Trash2Icon className="size-5" aria-hidden />
        </IconButton>
      </div>

      {listError ? (
        <FormError>{t(builderErrorKey(listError))}</FormError>
      ) : null}

      {day.day_exercises.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('builder.exercises.empty')}
        </p>
      ) : (
        <ol className="space-y-3">
          {day.day_exercises.map((dayExercise, exerciseIndex) => (
            <DayExerciseItem
              key={dayExercise.id}
              dayExercise={dayExercise}
              isWarmup={isWarmup}
              week={week}
              isFirst={exerciseIndex === 0}
              isLast={exerciseIndex === day.day_exercises.length - 1}
              moveDisabled={busy}
              onMove={(direction) => {
                move.reset()
                moveExercise.mutate({
                  exercises: day.day_exercises,
                  index: exerciseIndex,
                  direction,
                })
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
        onClick={() => setPickerOpen(true)}
      >
        <PlusIcon aria-hidden />
        {t('builder.exercises.add')}
      </Button>

      <NameDialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        title={t('builder.days.renameTitle')}
        label={t('builder.days.name')}
        initialName={day.name}
        onSave={(name) => rename.mutateAsync({ id: day.id, name })}
      />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t('builder.days.deleteTitle', { name: day.name })}
        description={t('builder.days.deleteDescription')}
        confirmLabel={t('builder.delete')}
        onConfirm={() => remove.mutateAsync({ id: day.id })}
      />
      <ExercisePickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        day={{ ...owner, id: day.id, kind: day.kind }}
        position={nextPosition(day.day_exercises)}
      />
    </section>
  )
}

/** The translations a set line needs, from `t`. */
function useSetFormatters() {
  const { t } = useTranslation()
  const effortLabel = (key: EffortLabelKey) => t(key)
  return {
    reps: (set: Parameters<typeof formatReps>[0]) =>
      formatReps(set, t('builder.sets.perSide')),
    effort: (set: Parameters<typeof formatEffort>[0]) =>
      formatEffort(set, effortLabel),
  }
}

function DayExerciseItem({
  dayExercise,
  isWarmup,
  week,
  isFirst,
  isLast,
  moveDisabled,
  onMove,
}: {
  dayExercise: DayExercise
  isWarmup: boolean
  week: number
  isFirst: boolean
  isLast: boolean
  moveDisabled: boolean
  onMove: (direction: -1 | 1) => void
}) {
  const { t } = useTranslation()
  const format = useSetFormatters()
  const [editorOpen, setEditorOpen] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const remove = useBuilderMutation(deleteDayExercise)

  // The embed is a many-to-one, so it is always there: the FK guarantees it.
  const name = dayExercise.exercise.name
  const archived = dayExercise.exercise.archived_at !== null
  const version = effectiveVersion(dayExercise.exercise_prescriptions, week)
  // Week 1 always has a version (D5), so the marker only means something
  // from week 2 on.
  const changesThisWeek =
    version !== null && week > 1 && version.from_week === week

  return (
    <li className="space-y-2 rounded-lg bg-muted/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 text-base font-semibold break-words">{name}</h3>
        {archived ? (
          <Badge variant="outline">{t('builder.exercises.archived')}</Badge>
        ) : null}
        {changesThisWeek ? (
          <Badge>{t('builder.sets.changesThisWeek')}</Badge>
        ) : null}
      </div>

      {dayExercise.notes ? (
        <p className="text-sm whitespace-pre-line text-muted-foreground">
          {dayExercise.notes}
        </p>
      ) : null}

      {version === null || version.prescribed_sets.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('builder.sets.none')}
        </p>
      ) : (
        <ol className="space-y-1">
          {version.prescribed_sets.map((set) => {
            const effort = format.effort(set)
            return (
              <li key={set.id} className="text-base">
                <span className="text-muted-foreground">
                  {t('builder.sets.setNumber', { number: set.set_number })}
                </span>{' '}
                <span className="font-medium">{format.reps(set)}</span>
                {effort === '' ? null : <> · {effort}</>}
                {set.notes ? (
                  <span className="text-muted-foreground"> · {set.notes}</span>
                ) : null}
              </li>
            )
          })}
        </ol>
      )}

      <div className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="mr-auto h-11 text-base"
          onClick={() => setEditorOpen(true)}
        >
          {t('builder.sets.edit')}
        </Button>
        <IconButton
          label={t('builder.exercises.moveUp', { name })}
          disabled={moveDisabled || isFirst}
          onClick={() => onMove(-1)}
        >
          <ArrowUpIcon className="size-5" aria-hidden />
        </IconButton>
        <IconButton
          label={t('builder.exercises.moveDown', { name })}
          disabled={moveDisabled || isLast}
          onClick={() => onMove(1)}
        >
          <ArrowDownIcon className="size-5" aria-hidden />
        </IconButton>
        <IconButton
          label={t('builder.exercises.notesNamed', { name })}
          onClick={() => setNotesOpen(true)}
        >
          <NotebookPenIcon className="size-5" aria-hidden />
        </IconButton>
        <IconButton
          label={t('builder.exercises.deleteNamed', { name })}
          onClick={() => setDeleteOpen(true)}
        >
          <Trash2Icon className="size-5" aria-hidden />
        </IconButton>
      </div>

      <SetEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        dayExercise={dayExercise}
        exerciseName={name}
        isWarmup={isWarmup}
        week={week}
      />
      <NotesDialog
        open={notesOpen}
        onOpenChange={setNotesOpen}
        dayExercise={dayExercise}
      />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t('builder.exercises.deleteTitle', { name })}
        description={t('builder.exercises.deleteDescription')}
        confirmLabel={t('builder.delete')}
        onConfirm={() => remove.mutateAsync({ id: dayExercise.id })}
      />
    </li>
  )
}

function NotesDialog({
  open,
  onOpenChange,
  dayExercise,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  dayExercise: DayExercise
}) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="text-lg">
            {t('builder.exercises.notesTitle')}
          </DialogTitle>
          <DialogDescription>
            {t('builder.exercises.notesDescription', {
              name: dayExercise.exercise.name,
            })}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <NotesForm
            dayExercise={dayExercise}
            onSaved={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function NotesForm({
  dayExercise,
  onSaved,
}: {
  dayExercise: DayExercise
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const [notes, setNotes] = useState(dayExercise.notes ?? '')
  const save = useBuilderMutation(updateDayExerciseNotes)

  function submit(event: FormEvent) {
    event.preventDefault()
    const trimmed = notes.trim()
    save.mutate(
      { id: dayExercise.id, notes: trimmed === '' ? null : trimmed },
      { onSuccess: onSaved },
    )
  }

  return (
    <form noValidate className="space-y-4" onSubmit={submit}>
      <div className="space-y-1.5">
        <label htmlFor={id} className="text-sm font-medium">
          {t('builder.exercises.notes')}
        </label>
        <Textarea
          id={id}
          name="notes"
          rows={4}
          className="min-h-24 text-base md:text-base"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </div>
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

/**
 * Picks a library exercise to add at the end of a day. Archived exercises
 * are not offered (they stay visible in the plans that already use them).
 */
function ExercisePickerDialog({
  open,
  onOpenChange,
  day,
  position,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  day: Owner & { id: string; kind: string }
  position: number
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
            {t('builder.exercises.pickerTitle')}
          </DialogTitle>
          <DialogDescription>
            {t('builder.exercises.pickerDescription')}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <ExercisePicker
            day={day}
            position={position}
            onAdded={() => onOpenChange(false)}
          />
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
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ExercisePicker({
  day,
  position,
  onAdded,
}: {
  day: Owner & { id: string; kind: string }
  position: number
  onAdded: () => void
}) {
  const { t } = useTranslation()
  const exercises = useExercises()
  const [query, setQuery] = useState('')
  const add = useBuilderMutation(addDayExercise)

  if (exercises.isPending) return <Loading />
  if (exercises.isError) {
    return (
      <LoadError
        message={t('builder.exercises.loadError')}
        onRetry={() => void exercises.refetch()}
      />
    )
  }

  const visible = visibleExercises(exercises.data, {
    query,
    categoryId: null,
    showArchived: false,
  })
  const hasAny = exercises.data.some((row) => row.archived_at === null)

  if (!hasAny) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {t('builder.exercises.libraryEmpty')}
        </p>
        <Button asChild size="lg" className="h-11 w-full text-base">
          <Link to="/trainer/exercises">
            {t('builder.exercises.openLibrary')}
          </Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <TextField
        label={t('builder.exercises.search')}
        type="search"
        name="exercise-search"
        autoComplete="off"
        enterKeyHint="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {add.isError ? (
        <FormError>{t(builderErrorKey(add.error))}</FormError>
      ) : null}
      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('builder.exercises.noResults')}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {visible.map((exercise) => (
            <li key={exercise.id}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center px-3 py-2 text-left text-base outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
                disabled={add.isPending}
                onClick={() =>
                  add.mutate(
                    { day, exerciseId: exercise.id, position },
                    { onSuccess: onAdded },
                  )
                }
              >
                {exercise.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {add.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t('builder.exercises.adding')}
        </p>
      ) : null}
    </div>
  )
}
