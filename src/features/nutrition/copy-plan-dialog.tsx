import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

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
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAthleteLabel } from '@/features/athletes/athlete-label'
import { useAthletes } from '@/features/athletes/athletes-api'
import { FormError, TextField } from '@/features/auth/form-fields'
import { LoadError, Loading } from '@/features/builder/builder-ui'
import { useNameError } from '@/features/builder/use-name-error'
import {
  parseLibraryName,
  type NameError,
} from '@/features/library/library-validation'

import {
  copyMealPlan,
  useAllMealPlans,
  useNutritionMutation,
} from './nutrition-api'
import { nutritionErrorKey } from './nutrition-errors'

/**
 * "Copy a plan": any meal plan of any of his active athletes (this one
 * included) becomes a new draft for this athlete (`copy_meal_plan`), then
 * opens in the builder. Mounted only while open, so it starts blank.
 */
export function CopyPlanDialog({
  open,
  onOpenChange,
  athleteId,
  athleteName,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  athleteId: string
  /** Already translated. */
  athleteName: string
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
            {t('nutrition.plans.copyTitle')}
          </DialogTitle>
          <DialogDescription>
            {t('nutrition.plans.copyDescription', { athlete: athleteName })}
          </DialogDescription>
        </DialogHeader>
        {open ? <CopyPlanForm athleteId={athleteId} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function CopyPlanForm({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const nameError = useNameError()
  const label = useAthleteLabel()
  const sourceFieldId = useId()
  const athletes = useAthletes()
  const plans = useAllMealPlans()
  const [sourceId, setSourceId] = useState('')
  const [sourceMissing, setSourceMissing] = useState(false)
  const [name, setName] = useState('')
  // While the trainer has not typed a name, it follows the chosen plan.
  const [nameEdited, setNameEdited] = useState(false)
  const [error, setError] = useState<NameError | null>(null)
  const copy = useNutritionMutation(copyMealPlan)

  if (athletes.isPending || plans.isPending) return <Loading />
  if (athletes.isError || plans.isError) {
    return (
      <LoadError
        message={t('nutrition.plans.loadError')}
        onRetry={() => {
          void athletes.refetch()
          void plans.refetch()
        }}
      />
    )
  }

  // His plans per active athlete (plans of former athletes are not his to
  // read any more), this athlete first.
  const groups = [...athletes.data]
    .sort((a, b) => Number(b.id === athleteId) - Number(a.id === athleteId))
    .map((athlete) => ({
      athlete,
      plans: plans.data.filter((plan) => plan.athlete_id === athlete.id),
    }))
    .filter((group) => group.plans.length > 0)

  function choose(id: string) {
    setSourceId(id)
    setSourceMissing(false)
    if (!nameEdited) {
      const source = plans.data?.find((plan) => plan.id === id)
      setName(
        source ? t('nutrition.plans.copyName', { name: source.name }) : '',
      )
      setError(null)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseLibraryName(name)
    setSourceMissing(sourceId === '')
    setError('error' in parsed ? parsed.error : null)
    if (sourceId === '' || 'error' in parsed) return
    copy.mutate(
      { sourceId, targetAthleteId: athleteId, name: parsed.name },
      { onSuccess: (id) => void navigate(`/trainer/meal-plans/${id}`) },
    )
  }

  if (groups.length === 0) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {t('nutrition.plans.noSources')}
        </p>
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
        </DialogFooter>
      </div>
    )
  }

  return (
    <form noValidate className="space-y-4" onSubmit={submit}>
      <div className="space-y-1.5">
        <label htmlFor={sourceFieldId} className="text-sm font-medium">
          {t('nutrition.plans.source')}
        </label>
        <Select value={sourceId} onValueChange={choose}>
          <SelectTrigger
            id={sourceFieldId}
            aria-invalid={sourceMissing ? true : undefined}
            className="h-11 w-full text-base data-[size=default]:h-11"
          >
            <SelectValue placeholder={t('nutrition.plans.sourcePlaceholder')} />
          </SelectTrigger>
          <SelectContent position="popper">
            {groups.map((group) => (
              <SelectGroup key={group.athlete.id}>
                <SelectLabel>{label(group.athlete)}</SelectLabel>
                {group.plans.map((plan) => (
                  <SelectItem
                    key={plan.id}
                    value={plan.id}
                    className="min-h-11 text-base"
                  >
                    {plan.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
        {sourceMissing ? (
          <p role="alert" className="text-sm text-destructive">
            {t('nutrition.plans.sourceRequired')}
          </p>
        ) : null}
      </div>
      <TextField
        label={t('nutrition.plans.name')}
        autoComplete="off"
        value={name}
        onChange={(event) => {
          setName(event.target.value)
          setNameEdited(true)
          setError(null)
        }}
        error={nameError(error)}
      />
      {copy.isError ? (
        <FormError>{t(nutritionErrorKey(copy.error))}</FormError>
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
          disabled={copy.isPending}
        >
          {t(
            copy.isPending
              ? 'nutrition.plans.copying'
              : 'nutrition.plans.copySubmit',
          )}
        </Button>
      </DialogFooter>
    </form>
  )
}
