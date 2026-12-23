import {
  CopyIcon,
  FilePlusIcon,
  FolderOpenIcon,
  PlayIcon,
  PlusIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router'

import { TrainerPage } from '@/components/trainer-page'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FormError } from '@/features/auth/form-fields'
import { MealPlansSection } from '@/features/nutrition/meal-plans-section'
import { ReviewTabs } from '@/features/review/review-tabs'

import { useAthleteLabel } from './athlete-label'
import {
  activateMesocycle,
  copyMesocycle,
  useAthleteMesocycles,
  useAthletes,
  useAthletesMutation,
  type AthleteSummary,
  type Mesocycle,
} from './athletes-api'
import { athletesErrorKey } from './athletes-errors'
import { parseIsoDate } from './next-monday'
import { PlanDialog, type PlanDialogMode } from './plan-dialog'

/**
 * One athlete (`/trainer/athletes/:athleteId`), in tabs (step 11, `?tab=`).
 * Planes: his mesocycles of this trainer, and the actions on them (assign a
 * template, copy a block to a new one, save a block as a template, activate
 * a block), and his meal plans. The other tabs review his logs.
 */
export function AthletePage() {
  const { t } = useTranslation()
  const athleteId = useParams().athleteId ?? ''
  const athletes = useAthletes()
  const label = useAthleteLabel()
  const athlete = athletes.data?.find((row) => row.id === athleteId) ?? null
  const [params] = useSearchParams()
  const onPlansTab = (params.get('tab') ?? 'plans') === 'plans'

  // Which copy the dialog makes. Kept while the dialog closes, so its title
  // does not change during the closing animation.
  const [planMode, setPlanMode] = useState<PlanDialogMode>({ kind: 'assign' })
  const [planOpen, setPlanOpen] = useState(false)

  function openPlanDialog(mode: PlanDialogMode) {
    setPlanMode(mode)
    setPlanOpen(true)
  }

  return (
    <TrainerPage
      title={athlete ? label(athlete) : t('athletes.athleteTitle')}
      backTo="/trainer/athletes"
      action={
        athlete && onPlansTab ? (
          <Button
            size="lg"
            className="h-11 text-base"
            onClick={() => openPlanDialog({ kind: 'assign' })}
          >
            <PlusIcon aria-hidden />
            {t('athletes.blocks.assign')}
          </Button>
        ) : null
      }
    >
      {athletes.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t('auth.loading')}
        </p>
      ) : athletes.isError ? (
        <div className="space-y-3">
          <FormError>{t('athletes.loadError')}</FormError>
          <Button
            variant="outline"
            size="lg"
            className="h-11 w-full text-base"
            onClick={() => void athletes.refetch()}
          >
            {t('athletes.retry')}
          </Button>
        </div>
      ) : athlete === null ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {t('athletes.notLinked')}
          </p>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="h-11 w-full text-base"
          >
            <Link to="/trainer/athletes">{t('athletes.backToList')}</Link>
          </Button>
        </div>
      ) : (
        <>
          <ReviewTabs
            key={athlete.id}
            athleteId={athlete.id}
            plans={
              <>
                <Blocks
                  athlete={athlete}
                  onCopy={(source) => openPlanDialog({ kind: 'copy', source })}
                />
                <MealPlansSection athlete={athlete} />
              </>
            }
          />
          <PlanDialog
            open={planOpen}
            onOpenChange={setPlanOpen}
            mode={planMode}
            athleteId={athlete.id}
            athleteName={label(athlete)}
          />
        </>
      )}
    </TrainerPage>
  )
}

function Blocks({
  athlete,
  onCopy,
}: {
  athlete: AthleteSummary
  onCopy: (source: Mesocycle) => void
}) {
  const { t } = useTranslation()
  const mesocycles = useAthleteMesocycles(athlete.id)
  const saveAsTemplate = useAthletesMutation(copyMesocycle)
  // The template just saved, for the confirmation under the title.
  const [savedTemplate, setSavedTemplate] = useState<{
    id: string
    name: string
  } | null>(null)
  // Which block the activation dialog is about. Kept while it closes.
  const [activating, setActivating] = useState<Mesocycle | null>(null)
  const [activateOpen, setActivateOpen] = useState(false)

  if (mesocycles.isPending) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t('auth.loading')}
      </p>
    )
  }
  if (mesocycles.isError) {
    return (
      <div className="space-y-3">
        <FormError>{t('athletes.blocks.loadError')}</FormError>
        <Button
          variant="outline"
          size="lg"
          className="h-11 w-full text-base"
          onClick={() => void mesocycles.refetch()}
        >
          {t('athletes.retry')}
        </Button>
      </div>
    )
  }

  const active = mesocycles.data.find((row) => row.status === 'active') ?? null

  function save(block: Mesocycle) {
    setSavedTemplate(null)
    saveAsTemplate.mutate(
      {
        sourceId: block.id,
        targetAthleteId: null,
        name: block.name,
        startsOn: null,
      },
      { onSuccess: (id) => setSavedTemplate({ id, name: block.name }) },
    )
  }

  return (
    <section className="space-y-4" aria-labelledby="athlete-blocks-title">
      <h2 id="athlete-blocks-title" className="text-xl font-semibold">
        {t('athletes.blocks.title')}
      </h2>

      {saveAsTemplate.isError ? (
        <FormError>{t(athletesErrorKey(saveAsTemplate.error))}</FormError>
      ) : null}
      {savedTemplate ? (
        <div
          role="status"
          className="space-y-2 rounded-lg border bg-card px-4 py-3 text-sm"
        >
          <p>
            {t('athletes.blocks.savedAsTemplate', {
              name: savedTemplate.name,
            })}
          </p>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="h-11 w-full text-base"
          >
            <Link to={`/trainer/programs/${savedTemplate.id}`}>
              {t('athletes.blocks.openTemplate')}
            </Link>
          </Button>
        </div>
      ) : null}

      {mesocycles.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('athletes.blocks.empty')}
        </p>
      ) : (
        <ul className="space-y-3">
          {mesocycles.data.map((block) => (
            <BlockCard
              key={block.id}
              block={block}
              saving={
                saveAsTemplate.isPending &&
                saveAsTemplate.variables.sourceId === block.id
              }
              busy={saveAsTemplate.isPending}
              onCopy={() => onCopy(block)}
              onSaveAsTemplate={() => save(block)}
              onActivate={() => {
                setActivating(block)
                setActivateOpen(true)
              }}
            />
          ))}
        </ul>
      )}

      {activating ? (
        <ActivateDialog
          open={activateOpen}
          onOpenChange={setActivateOpen}
          block={activating}
          current={active?.id === activating.id ? null : active}
          athlete={athlete}
        />
      ) : null}
    </section>
  )
}

const STATUS_KEYS = {
  draft: 'athletes.status.draft',
  active: 'athletes.status.active',
  archived: 'athletes.status.archived',
} as const

const STATUS_VARIANTS = {
  draft: 'outline',
  active: 'default',
  archived: 'secondary',
} as const

function isStatus(status: string): status is keyof typeof STATUS_KEYS {
  return Object.hasOwn(STATUS_KEYS, status)
}

function BlockCard({
  block,
  saving,
  busy,
  onCopy,
  onSaveAsTemplate,
  onActivate,
}: {
  block: Mesocycle
  saving: boolean
  busy: boolean
  onCopy: () => void
  onSaveAsTemplate: () => void
  onActivate: () => void
}) {
  const { t, i18n } = useTranslation()
  const startsOn = block.starts_on ? parseIsoDate(block.starts_on) : null
  const canActivate = block.starts_on !== null && block.status !== 'active'

  return (
    <li className="space-y-3 rounded-lg border bg-card p-4">
      <div className="space-y-1.5">
        <p className="font-medium break-words">{block.name}</p>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {isStatus(block.status) ? (
            <Badge variant={STATUS_VARIANTS[block.status]}>
              {t(STATUS_KEYS[block.status])}
            </Badge>
          ) : null}
          <span>
            {startsOn
              ? t('athletes.blocks.startsOn', {
                  date: new Intl.DateTimeFormat(i18n.language, {
                    dateStyle: 'medium',
                  }).format(startsOn),
                })
              : t('athletes.blocks.noStartsOn')}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
        <Button asChild variant="outline" size="lg" className="h-11 text-base">
          <Link to={`/trainer/programs/${block.id}`}>
            <FolderOpenIcon aria-hidden />
            {t('athletes.blocks.open')}
          </Link>
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="h-11 text-base"
          onClick={onCopy}
        >
          <CopyIcon aria-hidden />
          {t('athletes.blocks.copy')}
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="h-11 text-base"
          disabled={busy}
          onClick={onSaveAsTemplate}
        >
          <FilePlusIcon aria-hidden />
          {t(
            saving
              ? 'athletes.blocks.savingAsTemplate'
              : 'athletes.blocks.saveAsTemplate',
          )}
        </Button>
        {block.status === 'active' ? null : (
          <Button
            variant="outline"
            size="lg"
            className="h-11 text-base"
            disabled={!canActivate}
            onClick={onActivate}
          >
            <PlayIcon aria-hidden />
            {t('athletes.blocks.activate')}
          </Button>
        )}
      </div>
      {block.starts_on === null ? (
        <p className="text-sm text-muted-foreground">
          {t('athletes.blocks.activateNeedsDate')}
        </p>
      ) : null}
    </li>
  )
}

/**
 * Confirms an activation. It stays open while the request runs, so a
 * refusal (e.g. another trainer's active block) is shown in place.
 */
function ActivateDialog({
  open,
  onOpenChange,
  block,
  current,
  athlete,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  block: Mesocycle
  /** The athlete's active block that will be archived, if any. */
  current: Mesocycle | null
  athlete: AthleteSummary
}) {
  const { t } = useTranslation()
  const label = useAthleteLabel()
  const activate = useAthletesMutation(activateMesocycle)

  function changeOpen(next: boolean) {
    if (!next) activate.reset()
    onOpenChange(next)
  }

  return (
    <AlertDialog open={open} onOpenChange={changeOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="text-lg">
            {t('athletes.activateDialog.title', { name: block.name })}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-base">
            {t('athletes.activateDialog.description', {
              athlete: label(athlete),
            })}
            {current ? (
              <>
                {' '}
                {t('athletes.activateDialog.archivesCurrent', {
                  name: current.name,
                })}
              </>
            ) : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {activate.isError ? (
          <FormError>{t(athletesErrorKey(activate.error))}</FormError>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel size="lg" className="h-11 text-base">
            {t('athletes.activateDialog.cancel')}
          </AlertDialogCancel>
          <Button
            size="lg"
            className="h-11 text-base"
            disabled={activate.isPending}
            onClick={() =>
              activate.mutate(block.id, {
                onSuccess: () => changeOpen(false),
              })
            }
          >
            {t(
              activate.isPending
                ? 'athletes.activateDialog.confirming'
                : 'athletes.activateDialog.confirm',
            )}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
