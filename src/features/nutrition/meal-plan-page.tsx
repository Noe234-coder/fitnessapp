import { NotebookPenIcon, PencilIcon, PlusIcon } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'

import { TrainerPage } from '@/components/trainer-page'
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
import { LoadError, Loading, NameDialog } from '@/features/builder/builder-ui'
import { useNameError } from '@/features/builder/use-name-error'
import { nextPosition } from '@/features/library/category-order'
import {
  parseLibraryName,
  type NameError,
} from '@/features/library/library-validation'

import type { DayType } from './day-types'
import { dayTotals } from './macros'
import { DayTypeSelect, MealSection } from './meal-section'
import {
  addMeal,
  updateMealPlan,
  useMealPlan,
  useNutritionMutation,
  type MealPlanTree,
} from './nutrition-api'
import { nutritionErrorKey } from './nutrition-errors'
import { PlanStatusBadge } from './plan-status'
import { TargetHistory, TotalsPanel } from './totals-panel'

/**
 * One athlete's meal plan (`/trainer/meal-plans/:mealPlanId`): its
 * guidelines, its daily totals, its meals with their options and items,
 * and the saved daily targets. Every macro is computed from items × foods.
 * Draft, active and archived plans are all editable in place.
 */
export function MealPlanPage() {
  const { t } = useTranslation()
  const { mealPlanId = '' } = useParams()
  const plan = useMealPlan(mealPlanId)
  const tree = plan.data

  return (
    <TrainerPage
      title={tree ? tree.name : t('nutrition.plan.title')}
      backTo={
        tree ? `/trainer/athletes/${tree.athlete_id}` : '/trainer/athletes'
      }
    >
      {plan.isPending ? (
        <Loading />
      ) : plan.isError ? (
        <LoadError
          message={t('nutrition.plan.loadError')}
          onRetry={() => void plan.refetch()}
        />
      ) : !tree ? (
        <p className="text-muted-foreground">{t('nutrition.plan.notFound')}</p>
      ) : (
        <PlanEditor key={tree.id} tree={tree} />
      )}
    </TrainerPage>
  )
}

function PlanEditor({ tree }: { tree: MealPlanTree }) {
  const { t } = useTranslation()
  const [renameOpen, setRenameOpen] = useState(false)
  const [guidelinesOpen, setGuidelinesOpen] = useState(false)
  const rename = useNutritionMutation(updateMealPlan)
  const owner = { trainer_id: tree.trainer_id, athlete_id: tree.athlete_id }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-base">
          {t('nutrition.plan.athlete', {
            name: tree.athlete?.full_name ?? t('nutrition.plan.noName'),
          })}
        </p>
        <PlanStatusBadge status={tree.status} />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11 text-base"
          onClick={() => setRenameOpen(true)}
        >
          <PencilIcon aria-hidden />
          {t('nutrition.plan.rename')}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11 text-base"
          onClick={() => setGuidelinesOpen(true)}
        >
          <NotebookPenIcon aria-hidden />
          {t('nutrition.plan.guidelines')}
        </Button>
      </div>

      {tree.guidelines ? (
        <section className="space-y-1">
          <h2 className="text-sm font-medium text-muted-foreground">
            {t('nutrition.plan.guidelines')}
          </h2>
          <p className="text-sm whitespace-pre-line">{tree.guidelines}</p>
        </section>
      ) : null}

      <TotalsPanel athleteId={tree.athlete_id} totals={dayTotals(tree.meals)} />

      <section className="space-y-4" aria-labelledby="meal-plan-meals-title">
        <h2 id="meal-plan-meals-title" className="text-xl font-semibold">
          {t('nutrition.meals.title')}
        </h2>
        {tree.meals.length === 0 ? (
          <p className="text-muted-foreground">{t('nutrition.meals.empty')}</p>
        ) : (
          tree.meals.map((meal, index) => (
            <MealSection
              key={meal.id}
              meal={meal}
              owner={owner}
              siblings={tree.meals}
              index={index}
            />
          ))
        )}
        <AddMealForm tree={tree} />
      </section>

      <TargetHistory athleteId={tree.athlete_id} />

      <NameDialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        title={t('nutrition.plan.renameTitle')}
        label={t('nutrition.plans.name')}
        initialName={tree.name}
        errorKey={nutritionErrorKey}
        onSave={(name) => rename.mutateAsync({ id: tree.id, name })}
      />
      <GuidelinesDialog
        open={guidelinesOpen}
        onOpenChange={setGuidelinesOpen}
        tree={tree}
      />
    </div>
  )
}

/** Adds a meal at the end of the plan. */
function AddMealForm({ tree }: { tree: MealPlanTree }) {
  const { t } = useTranslation()
  const nameError = useNameError()
  const [name, setName] = useState('')
  const [dayType, setDayType] = useState<DayType>('all')
  const [error, setError] = useState<NameError | null>(null)
  const add = useNutritionMutation(addMeal)

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseLibraryName(name)
    if ('error' in parsed) {
      setError(parsed.error)
      return
    }
    setError(null)
    add.mutate(
      {
        plan: {
          id: tree.id,
          trainer_id: tree.trainer_id,
          athlete_id: tree.athlete_id,
        },
        name: parsed.name,
        dayType,
        position: nextPosition(tree.meals),
      },
      {
        onSuccess: () => {
          setName('')
          setDayType('all')
        },
      },
    )
  }

  return (
    <form
      noValidate
      className="space-y-3 rounded-xl border border-dashed p-3"
      onSubmit={submit}
    >
      <h3 className="text-base font-semibold">
        {t('nutrition.meals.addTitle')}
      </h3>
      <TextField
        label={t('nutrition.meals.name')}
        placeholder={t('nutrition.meals.namePlaceholder')}
        autoComplete="off"
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={nameError(error)}
      />
      <DayTypeSelect value={dayType} onChange={setDayType} />
      {add.isError ? (
        <FormError>{t(nutritionErrorKey(add.error))}</FormError>
      ) : null}
      <Button
        type="submit"
        size="lg"
        className="h-11 w-full text-base"
        disabled={add.isPending}
      >
        <PlusIcon aria-hidden />
        {t('nutrition.meals.add')}
      </Button>
    </form>
  )
}

function GuidelinesDialog({
  open,
  onOpenChange,
  tree,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  tree: MealPlanTree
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
            {t('nutrition.plan.guidelinesTitle')}
          </DialogTitle>
          <DialogDescription>
            {t('nutrition.plan.guidelinesDescription')}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <GuidelinesForm tree={tree} onSaved={() => onOpenChange(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function GuidelinesForm({
  tree,
  onSaved,
}: {
  tree: MealPlanTree
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const [text, setText] = useState(tree.guidelines ?? '')
  const save = useNutritionMutation(updateMealPlan)

  function submit(event: FormEvent) {
    event.preventDefault()
    const trimmed = text.trim()
    save.mutate(
      { id: tree.id, guidelines: trimmed === '' ? null : trimmed },
      { onSuccess: onSaved },
    )
  }

  return (
    <form noValidate className="space-y-4" onSubmit={submit}>
      <div className="space-y-1.5">
        <label htmlFor={id} className="text-sm font-medium">
          {t('nutrition.plan.guidelines')}
        </label>
        <Textarea
          id={id}
          rows={8}
          className="min-h-40 text-base md:text-base"
          value={text}
          onChange={(event) => setText(event.target.value)}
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
