import { ChevronRightIcon } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'

import { TrainerPage } from '@/components/trainer-page'
import { Button } from '@/components/ui/button'
import { FormError, TextField } from '@/features/auth/form-fields'
import { useTrainerId } from '@/features/library/library-api'
import {
  parseLibraryName,
  type NameError,
} from '@/features/library/library-validation'

import {
  createMesocycle,
  useBuilderMutation,
  useTemplates,
} from './builder-api'
import { builderErrorKey } from './builder-errors'
import { LoadError, Loading } from './builder-ui'
import { useNameError } from './use-name-error'

/**
 * The trainer's program templates (`/trainer/programs`) and a form to start
 * a new one. Athletes' blocks are reached from each athlete's page.
 */
export function ProgramsPage() {
  const { t } = useTranslation()
  return (
    <TrainerPage title={t('builder.title')} backTo="/">
      <p className="text-muted-foreground">
        {t('builder.programs.description')}
      </p>
      <NewProgramForm />
      <TemplateList />
    </TrainerPage>
  )
}

function NewProgramForm() {
  const { t } = useTranslation()
  const nameError = useNameError()
  const navigate = useNavigate()
  const trainerId = useTrainerId()
  const [name, setName] = useState('')
  const [error, setError] = useState<NameError | null>(null)
  const create = useBuilderMutation(createMesocycle)

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseLibraryName(name)
    if ('error' in parsed) {
      setError(parsed.error)
      return
    }
    setError(null)
    create.mutate(
      { trainerId, name: parsed.name },
      { onSuccess: (id) => void navigate(`/trainer/programs/${id}`) },
    )
  }

  return (
    <form noValidate className="space-y-3" onSubmit={submit}>
      <TextField
        label={t('builder.programs.newName')}
        name="program-name"
        autoComplete="off"
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={nameError(error)}
      />
      {create.isError ? (
        <FormError>{t(builderErrorKey(create.error))}</FormError>
      ) : null}
      <Button
        type="submit"
        size="lg"
        className="h-11 w-full text-base"
        disabled={create.isPending}
      >
        {t(
          create.isPending
            ? 'builder.programs.creating'
            : 'builder.programs.create',
        )}
      </Button>
    </form>
  )
}

function TemplateList() {
  const { t } = useTranslation()
  const templates = useTemplates()

  if (templates.isPending) return <Loading />
  if (templates.isError) {
    return (
      <LoadError
        message={t('builder.programs.loadError')}
        onRetry={() => void templates.refetch()}
      />
    )
  }

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">
        {t('builder.programs.templatesTitle')}
      </h2>
      {templates.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('builder.programs.empty')}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {templates.data.map((template) => (
            <li key={template.id}>
              <Link
                to={`/trainer/programs/${template.id}`}
                className="flex min-h-14 items-center gap-2 px-4 py-2 text-base font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="min-w-0 flex-1 break-words">
                  {template.name}
                </span>
                <ChevronRightIcon
                  className="size-5 text-muted-foreground"
                  aria-hidden
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
