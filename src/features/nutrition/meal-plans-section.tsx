import {
  ArchiveIcon,
  CopyIcon,
  FolderOpenIcon,
  PlayIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { useAthleteLabel } from '@/features/athletes/athlete-label'
import type { AthleteSummary } from '@/features/athletes/athletes-api'
import {
  ConfirmDialog,
  LoadError,
  Loading,
  NameDialog,
} from '@/features/builder/builder-ui'
import { useTrainerId } from '@/features/library/library-api'

import { ConfirmActionDialog } from './confirm-action-dialog'
import { CopyPlanDialog } from './copy-plan-dialog'
import {
  activateMealPlan,
  archiveMealPlan,
  createMealPlan,
  deleteMealPlan,
  useAthleteMealPlans,
  useNutritionMutation,
  type MealPlanSummary,
} from './nutrition-api'
import { nutritionErrorKey } from './nutrition-errors'
import { PlanStatusBadge } from './plan-status'

type PlanAction = 'activate' | 'archive' | 'delete'

/**
 * The "Nutrición" section of an athlete's page: his meal plans by this
 * trainer (active, drafts, archived), and the actions on them.
 */
export function MealPlansSection({ athlete }: { athlete: AthleteSummary }) {
  const { t } = useTranslation()
  const label = useAthleteLabel()
  const navigate = useNavigate()
  const trainerId = useTrainerId()
  const plans = useAthleteMealPlans(athlete.id)
  const create = useNutritionMutation(createMealPlan)
  const activate = useNutritionMutation(activateMealPlan)
  const archive = useNutritionMutation(archiveMealPlan)
  const remove = useNutritionMutation(deleteMealPlan)
  const [newOpen, setNewOpen] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)
  // Which plan and action the confirmation is about. Kept while it closes.
  const [pending, setPending] = useState<{
    plan: MealPlanSummary
    action: PlanAction
  } | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)

  function ask(plan: MealPlanSummary, action: PlanAction) {
    setPending({ plan, action })
    setConfirmOpen(true)
  }

  const active = plans.data?.find((plan) => plan.status === 'active') ?? null

  return (
    <section className="space-y-4" aria-labelledby="athlete-nutrition-title">
      <h2 id="athlete-nutrition-title" className="text-xl font-semibold">
        {t('nutrition.title')}
      </h2>
      <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
        <Button
          size="lg"
          className="h-11 text-base"
          onClick={() => setNewOpen(true)}
        >
          <PlusIcon aria-hidden />
          {t('nutrition.plans.new')}
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="h-11 text-base"
          onClick={() => setCopyOpen(true)}
        >
          <CopyIcon aria-hidden />
          {t('nutrition.plans.copy')}
        </Button>
      </div>

      {plans.isPending ? (
        <Loading />
      ) : plans.isError ? (
        <LoadError
          message={t('nutrition.plans.loadError')}
          onRetry={() => void plans.refetch()}
        />
      ) : plans.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('nutrition.plans.empty')}
        </p>
      ) : (
        <ul className="space-y-3">
          {plans.data.map((plan) => (
            <li
              key={plan.id}
              className="space-y-3 rounded-lg border bg-card p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium break-words">{plan.name}</p>
                <PlanStatusBadge status={plan.status} />
              </div>
              <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="h-11 text-base"
                >
                  <Link to={`/trainer/meal-plans/${plan.id}`}>
                    <FolderOpenIcon aria-hidden />
                    {t('nutrition.plans.open')}
                  </Link>
                </Button>
                {plan.status === 'active' ? (
                  <Button
                    variant="outline"
                    size="lg"
                    className="h-11 text-base"
                    onClick={() => ask(plan, 'archive')}
                  >
                    <ArchiveIcon aria-hidden />
                    {t('nutrition.plans.archive')}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="lg"
                    className="h-11 text-base"
                    onClick={() => ask(plan, 'activate')}
                  >
                    <PlayIcon aria-hidden />
                    {t('nutrition.plans.activate')}
                  </Button>
                )}
                {plan.status === 'draft' ? (
                  <Button
                    variant="outline"
                    size="lg"
                    className="h-11 text-base"
                    onClick={() => ask(plan, 'delete')}
                  >
                    <Trash2Icon aria-hidden />
                    {t('nutrition.delete')}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <NameDialog
        open={newOpen}
        onOpenChange={setNewOpen}
        title={t('nutrition.plans.newTitle')}
        label={t('nutrition.plans.name')}
        initialName=""
        errorKey={nutritionErrorKey}
        onSave={async (name) => {
          const id = await create.mutateAsync({
            trainerId,
            athleteId: athlete.id,
            name,
          })
          await navigate(`/trainer/meal-plans/${id}`)
        }}
      />
      <CopyPlanDialog
        open={copyOpen}
        onOpenChange={setCopyOpen}
        athleteId={athlete.id}
        athleteName={label(athlete)}
      />
      {pending?.action === 'delete' ? (
        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={t('nutrition.plans.deleteTitle', { name: pending.plan.name })}
          description={t('nutrition.plans.deleteDescription')}
          confirmLabel={t('nutrition.delete')}
          errorKey={nutritionErrorKey}
          onConfirm={() => remove.mutateAsync(pending.plan.id)}
        />
      ) : pending ? (
        <ConfirmActionDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={t(
            pending.action === 'activate'
              ? 'nutrition.plans.activateTitle'
              : 'nutrition.plans.archiveTitle',
            { name: pending.plan.name },
          )}
          description={
            pending.action === 'archive'
              ? t('nutrition.plans.archiveDescription', {
                  athlete: label(athlete),
                })
              : active && active.id !== pending.plan.id
                ? t('nutrition.plans.activateReplaces', {
                    athlete: label(athlete),
                    current: active.name,
                  })
                : t('nutrition.plans.activateDescription', {
                    athlete: label(athlete),
                  })
          }
          confirmLabel={t(
            pending.action === 'activate'
              ? 'nutrition.plans.activate'
              : 'nutrition.plans.archive',
          )}
          pendingLabel={t('nutrition.saving')}
          onConfirm={() =>
            pending.action === 'activate'
              ? activate.mutateAsync(pending.plan.id)
              : archive.mutateAsync(pending.plan.id)
          }
        />
      ) : null}
    </section>
  )
}
