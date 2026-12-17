import { useQueryClient } from '@tanstack/react-query'
import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'

import { TrainerPage } from '@/components/trainer-page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FormError, TextField } from '@/features/auth/form-fields'
import { nextPosition } from '@/features/library/category-order'
import {
  parseLibraryName,
  type NameError,
} from '@/features/library/library-validation'

import {
  addTrainingDay,
  builderKeys,
  deleteMesocycle,
  renameMesocycle,
  useBuilderMutation,
  useMesocycle,
  type MesocycleTree,
} from './builder-api'
import { builderErrorKey } from './builder-errors'
import { ConfirmDialog, LoadError, Loading, NameDialog } from './builder-ui'
import { useNameError } from './use-name-error'
import { DaySection } from './day-section'
import { currentProgramWeek } from './prescription'
import { WeekPicker } from './week-picker'

/** Where the back link goes: the athlete's page, or the template list. */
function backPath(tree: MesocycleTree | null | undefined): string {
  return tree?.athlete_id
    ? `/trainer/athletes/${tree.athlete_id}`
    : '/trainer/programs'
}

/**
 * One mesocycle (`/trainer/programs/:mesocycleId`), a template or an
 * athlete's block: its days, their exercises, and the sets of the chosen
 * program week.
 */
export function ProgramPage() {
  const { t } = useTranslation()
  const { mesocycleId = '' } = useParams()
  const mesocycle = useMesocycle(mesocycleId)
  const tree = mesocycle.data

  return (
    <TrainerPage
      title={tree ? tree.name : t('builder.programTitle')}
      backTo={backPath(tree)}
    >
      {mesocycle.isPending ? (
        <Loading />
      ) : mesocycle.isError ? (
        <LoadError
          message={t('builder.program.loadError')}
          onRetry={() => void mesocycle.refetch()}
        />
      ) : !tree ? (
        <p className="text-muted-foreground">{t('builder.program.notFound')}</p>
      ) : (
        // Keyed: another program starts again from its own week.
        <ProgramEditor key={tree.id} tree={tree} />
      )}
    </TrainerPage>
  )
}

function ProgramEditor({ tree }: { tree: MesocycleTree }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [renameOpen, setRenameOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const rename = useBuilderMutation(renameMesocycle)

  // Templates open on week 1; an athlete's block on the week he is in.
  const currentWeek =
    tree.athlete_id !== null && tree.starts_on !== null
      ? currentProgramWeek(tree.starts_on, new Date())
      : null
  const [week, setWeek] = useState(currentWeek ?? 1)

  const warmup = tree.training_days.find((day) => day.kind === 'warmup')
  const trainingDays = tree.training_days.filter((day) => day.kind !== 'warmup')
  const owner = { trainer_id: tree.trainer_id, athlete_id: tree.athlete_id }

  const startsOn =
    tree.starts_on === null
      ? null
      : new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long' }).format(
          new Date(`${tree.starts_on}T00:00:00`),
        )

  return (
    <div className="space-y-6">
      {tree.athlete_id !== null ? (
        <div className="space-y-1">
          <p className="text-base">
            {t('builder.program.athlete', {
              name: tree.athlete?.full_name ?? t('builder.program.noName'),
            })}
          </p>
          <p className="text-sm text-muted-foreground">
            {startsOn === null
              ? t('builder.program.noStart')
              : t('builder.program.startsOn', { date: startsOn })}
          </p>
          <Badge variant={tree.status === 'active' ? 'default' : 'secondary'}>
            {t(
              tree.status === 'active'
                ? 'builder.status.active'
                : tree.status === 'archived'
                  ? 'builder.status.archived'
                  : 'builder.status.draft',
            )}
          </Badge>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {t('builder.program.templateHint')}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11 text-base"
          onClick={() => setRenameOpen(true)}
        >
          <PencilIcon aria-hidden />
          {t('builder.program.rename')}
        </Button>
        <Button
          type="button"
          variant="destructive"
          size="lg"
          className="h-11 text-base"
          onClick={() => setDeleteOpen(true)}
        >
          <Trash2Icon aria-hidden />
          {t('builder.delete')}
        </Button>
      </div>

      <WeekPicker
        week={week}
        onChange={setWeek}
        startsOn={tree.athlete_id !== null ? tree.starts_on : null}
        currentWeek={currentWeek}
      />

      {tree.training_days.length === 0 ? (
        <p className="text-muted-foreground">{t('builder.days.empty')}</p>
      ) : (
        <div className="space-y-4">
          {warmup ? (
            <DaySection
              day={warmup}
              owner={owner}
              week={week}
              siblings={null}
              index={0}
            />
          ) : null}
          {trainingDays.map((day, index) => (
            <DaySection
              key={day.id}
              day={day}
              owner={owner}
              week={week}
              siblings={trainingDays}
              index={index}
            />
          ))}
        </div>
      )}

      <AddDayForm tree={tree} hasWarmup={warmup !== undefined} />

      <NameDialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        title={t('builder.program.renameTitle')}
        label={t('builder.program.name')}
        initialName={tree.name}
        onSave={(name) => rename.mutateAsync({ id: tree.id, name })}
      />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t('builder.program.deleteTitle', { name: tree.name })}
        description={t('builder.program.deleteDescription')}
        confirmLabel={t('builder.delete')}
        onConfirm={async () => {
          // Not a useBuilderMutation: leave the page before the queries
          // refresh, so it never shows the deleted program as "not found".
          await deleteMesocycle({ id: tree.id })
          await navigate(backPath(tree), { replace: true })
          queryClient.removeQueries({
            queryKey: builderKeys.mesocycle(tree.id),
          })
          void queryClient.invalidateQueries({ queryKey: builderKeys.all })
        }}
      />
    </div>
  )
}

/** Adds a training day at the end, or the one warm-up day (D7). */
function AddDayForm({
  tree,
  hasWarmup,
}: {
  tree: MesocycleTree
  hasWarmup: boolean
}) {
  const { t } = useTranslation()
  const nameError = useNameError()
  const [name, setName] = useState('')
  const [error, setError] = useState<NameError | null>(null)
  const add = useBuilderMutation(addTrainingDay)
  const mesocycle = {
    id: tree.id,
    trainer_id: tree.trainer_id,
    athlete_id: tree.athlete_id,
  }
  const position = nextPosition(tree.training_days)

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseLibraryName(name)
    if ('error' in parsed) {
      setError(parsed.error)
      return
    }
    setError(null)
    add.mutate(
      { mesocycle, name: parsed.name, kind: 'training', position },
      { onSuccess: () => setName('') },
    )
  }

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{t('builder.days.addTitle')}</h2>
      <form noValidate className="space-y-3" onSubmit={submit}>
        <TextField
          label={t('builder.days.newName')}
          placeholder={t('builder.days.newNamePlaceholder')}
          name="day-name"
          autoComplete="off"
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={nameError(error)}
        />
        {add.isError ? (
          <FormError>{t(builderErrorKey(add.error))}</FormError>
        ) : null}
        <Button
          type="submit"
          size="lg"
          className="h-11 w-full text-base"
          disabled={add.isPending}
        >
          <PlusIcon aria-hidden />
          {t('builder.days.add')}
        </Button>
      </form>
      {hasWarmup ? null : (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11 w-full text-base"
          disabled={add.isPending}
          onClick={() =>
            add.mutate({
              mesocycle,
              name: t('builder.days.warmupDefaultName'),
              kind: 'warmup',
              position,
            })
          }
        >
          <PlusIcon aria-hidden />
          {t('builder.days.addWarmup')}
        </Button>
      )}
    </section>
  )
}
