import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'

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
import { FormError, TextField } from '@/features/auth/form-fields'

import {
  copyMesocycle,
  useAthletesMutation,
  useTemplates,
  type Mesocycle,
} from './athletes-api'
import { athletesErrorKey } from './athletes-errors'
import { nextMonday } from './next-monday'
import {
  parsePlanForm,
  PLAN_NAME_MAX_LENGTH,
  type PlanFormErrors,
} from './plan-form'

/**
 * What the dialog copies: a template the trainer picks (assign), or one of
 * the athlete's blocks (copy to his next block).
 */
export type PlanDialogMode =
  { kind: 'assign' } | { kind: 'copy'; source: Mesocycle }

/**
 * The "assign program" / "copy to new block" dialog. Both copy a mesocycle
 * to the athlete as a new draft block (`copy_mesocycle`), then open it in
 * the builder. The form is mounted only while the dialog is open, so it
 * starts from its defaults every time.
 */
export function PlanDialog({
  open,
  onOpenChange,
  mode,
  athleteId,
  athleteName,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: PlanDialogMode
  athleteId: string
  /** Already translated, for the description. */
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
            {t(
              mode.kind === 'assign'
                ? 'athletes.planForm.assignTitle'
                : 'athletes.planForm.copyTitle',
            )}
          </DialogTitle>
          <DialogDescription>
            {mode.kind === 'assign'
              ? t('athletes.planForm.assignDescription', {
                  athlete: athleteName,
                })
              : t('athletes.planForm.copyDescription', {
                  name: mode.source.name,
                })}
          </DialogDescription>
        </DialogHeader>
        <PlanForm
          key={mode.kind === 'copy' ? mode.source.id : 'assign'}
          mode={mode}
          athleteId={athleteId}
        />
      </DialogContent>
    </Dialog>
  )
}

const noErrors: PlanFormErrors = { sourceId: null, name: null, startsOn: null }

function PlanForm({
  mode,
  athleteId,
}: {
  mode: PlanDialogMode
  athleteId: string
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const templateFieldId = useId()
  const templateErrorId = `${templateFieldId}-error`
  const templates = useTemplates()

  const [templateId, setTemplateId] = useState('')
  const [name, setName] = useState(
    mode.kind === 'copy'
      ? t('athletes.planForm.copyName', { name: mode.source.name })
      : '',
  )
  // While the trainer has not typed a name, it follows the chosen template.
  const [nameEdited, setNameEdited] = useState(false)
  const [startsOn, setStartsOn] = useState(() => nextMonday(new Date()))
  const [errors, setErrors] = useState<PlanFormErrors>(noErrors)

  const copy = useAthletesMutation(copyMesocycle)

  function chooseTemplate(id: string) {
    setTemplateId(id)
    setErrors((current) => ({ ...current, sourceId: null, name: null }))
    if (!nameEdited) {
      setName(templates.data?.find((row) => row.id === id)?.name ?? '')
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parsePlanForm({
      sourceId: mode.kind === 'copy' ? mode.source.id : templateId,
      name,
      startsOn,
    })
    if ('errors' in parsed) {
      setErrors(parsed.errors)
      return
    }
    setErrors(noErrors)
    copy.mutate(
      {
        sourceId: parsed.values.sourceId,
        targetAthleteId: athleteId,
        name: parsed.values.name,
        startsOn: parsed.values.startsOn,
      },
      { onSuccess: (id) => void navigate(`/trainer/programs/${id}`) },
    )
  }

  const noTemplates =
    mode.kind === 'assign' && templates.isSuccess && templates.data.length === 0

  return (
    <form noValidate className="space-y-4" onSubmit={submit}>
      {mode.kind === 'assign' ? (
        <div className="space-y-1.5">
          <label htmlFor={templateFieldId} className="text-sm font-medium">
            {t('athletes.planForm.template')}
          </label>
          {templates.isPending ? (
            <p role="status" className="text-sm text-muted-foreground">
              {t('auth.loading')}
            </p>
          ) : templates.isError ? (
            <div className="space-y-2">
              <FormError>{t(athletesErrorKey(templates.error))}</FormError>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="h-11 w-full text-base"
                onClick={() => void templates.refetch()}
              >
                {t('athletes.retry')}
              </Button>
            </div>
          ) : noTemplates ? (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                {t('athletes.planForm.noTemplates')}
              </p>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="h-11 w-full text-base"
              >
                <Link to="/trainer/programs">
                  {t('athletes.planForm.goToPrograms')}
                </Link>
              </Button>
            </div>
          ) : (
            <>
              <Select value={templateId} onValueChange={chooseTemplate}>
                <SelectTrigger
                  id={templateFieldId}
                  aria-invalid={errors.sourceId ? true : undefined}
                  aria-describedby={
                    errors.sourceId ? templateErrorId : undefined
                  }
                  className="h-11 w-full text-base data-[size=default]:h-11"
                >
                  <SelectValue
                    placeholder={t('athletes.planForm.templatePlaceholder')}
                  />
                </SelectTrigger>
                <SelectContent position="popper">
                  {templates.data.map((row) => (
                    <SelectItem
                      key={row.id}
                      value={row.id}
                      className="min-h-11 text-base"
                    >
                      {row.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.sourceId ? (
                <p
                  id={templateErrorId}
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {t('athletes.planForm.templateRequired')}
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      <TextField
        label={t('athletes.planForm.name')}
        name="block-name"
        autoComplete="off"
        value={name}
        onChange={(event) => {
          setName(event.target.value)
          setNameEdited(true)
          setErrors((current) => ({ ...current, name: null }))
        }}
        error={
          errors.name === 'required'
            ? t('athletes.planForm.nameRequired')
            : errors.name === 'tooLong'
              ? t('athletes.planForm.nameTooLong', {
                  max: PLAN_NAME_MAX_LENGTH,
                })
              : null
        }
      />
      <TextField
        label={t('athletes.planForm.startsOn')}
        type="date"
        name="starts-on"
        value={startsOn}
        onChange={(event) => {
          setStartsOn(event.target.value)
          setErrors((current) => ({ ...current, startsOn: null }))
        }}
        error={
          errors.startsOn === 'required'
            ? t('athletes.planForm.startsOnRequired')
            : errors.startsOn === 'notMonday'
              ? t('athletes.planForm.startsOnNotMonday')
              : null
        }
      />
      {copy.isError ? (
        <FormError>{t(athletesErrorKey(copy.error))}</FormError>
      ) : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 text-base"
          >
            {t('athletes.planForm.cancel')}
          </Button>
        </DialogClose>
        <Button
          type="submit"
          size="lg"
          className="h-11 text-base"
          disabled={copy.isPending || noTemplates}
        >
          {t(
            copy.isPending
              ? 'athletes.planForm.submitting'
              : 'athletes.planForm.submit',
          )}
        </Button>
      </DialogFooter>
    </form>
  )
}
