import type { ParseKeys } from 'i18next'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FormError, TextField } from '@/features/auth/form-fields'
import {
  parseLibraryName,
  type NameError,
} from '@/features/library/library-validation'

import { builderErrorKey } from './builder-errors'
import { useNameError } from './use-name-error'

// Small building blocks shared by the builder's screens.

/** A 44 px icon-only button with an accessible label. */
export function IconButton({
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
      type="button"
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

/** The loading line of a screen or a list. */
export function Loading() {
  const { t } = useTranslation()
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {t('auth.loading')}
    </p>
  )
}

/** A failed read, with a retry button. */
export function LoadError({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3">
      <FormError>{message}</FormError>
      <Button
        variant="outline"
        size="lg"
        className="h-11 w-full text-base"
        onClick={onRetry}
      >
        {t('builder.retry')}
      </Button>
    </div>
  )
}

/**
 * The i18n key of a failed write, for the dialogs below. The builder's by
 * default; another feature passes its own (e.g. the meal builder's).
 */
type ErrorKeyOf = (error: unknown) => ParseKeys

/**
 * A dialog with one name field (rename a program or a day). `onSave` runs
 * the write; the dialog closes when it succeeds and shows its error
 * otherwise.
 */
export function NameDialog({
  open,
  onOpenChange,
  title,
  label,
  initialName,
  onSave,
  errorKey = builderErrorKey,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  label: string
  initialName: string
  onSave: (name: string) => Promise<unknown>
  errorKey?: ErrorKeyOf
}) {
  // Like ConfirmDialog: no closing while the save runs, or its error is lost.
  const [pending, setPending] = useState(false)
  function changeOpen(next: boolean) {
    if (!pending) onOpenChange(next)
  }
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="text-lg">{title}</DialogTitle>
        </DialogHeader>
        {open ? (
          <NameForm
            label={label}
            initialName={initialName}
            onSave={onSave}
            errorKey={errorKey}
            onPendingChange={setPending}
            onSaved={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function NameForm({
  label,
  initialName,
  onSave,
  errorKey,
  onPendingChange,
  onSaved,
}: {
  label: string
  initialName: string
  onSave: (name: string) => Promise<unknown>
  errorKey: ErrorKeyOf
  onPendingChange: (pending: boolean) => void
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const nameError = useNameError()
  const [name, setName] = useState(initialName)
  const [error, setError] = useState<NameError | null>(null)
  const [saveError, setSaveError] = useState<unknown>(null)
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseLibraryName(name)
    if ('error' in parsed) {
      setError(parsed.error)
      return
    }
    setError(null)
    setSaveError(null)
    setPending(true)
    onPendingChange(true)
    try {
      await onSave(parsed.name)
      onPendingChange(false)
      onSaved()
    } catch (caught) {
      setSaveError(caught)
      setPending(false)
      onPendingChange(false)
    }
  }

  return (
    <form noValidate className="space-y-4" onSubmit={(e) => void submit(e)}>
      <TextField
        label={label}
        name="name"
        autoComplete="off"
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={nameError(error)}
      />
      {saveError !== null ? (
        <FormError>{t(errorKey(saveError))}</FormError>
      ) : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 text-base"
            disabled={pending}
          >
            {t('builder.cancel')}
          </Button>
        </DialogClose>
        <Button
          type="submit"
          size="lg"
          className="h-11 text-base"
          disabled={pending}
        >
          {t(pending ? 'builder.saving' : 'builder.save')}
        </Button>
      </DialogFooter>
    </form>
  )
}

/**
 * A confirmation for a destructive action. It stays open while the action
 * runs and shows its error (e.g. hasLogs) instead of closing.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  onConfirm,
  errorKey = builderErrorKey,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  confirmLabel: string
  onConfirm: () => Promise<unknown>
  errorKey?: ErrorKeyOf
}) {
  const { t } = useTranslation()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>(null)

  function changeOpen(next: boolean) {
    if (pending) return
    if (!next) setError(null)
    onOpenChange(next)
  }

  async function confirm() {
    setError(null)
    setPending(true)
    try {
      await onConfirm()
      setPending(false)
      onOpenChange(false)
    } catch (caught) {
      setError(caught)
      setPending(false)
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={changeOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="text-lg">{title}</AlertDialogTitle>
          <AlertDialogDescription className="text-base">
            {description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error !== null ? <FormError>{t(errorKey(error))}</FormError> : null}
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11 text-base" disabled={pending}>
            {t('builder.cancel')}
          </AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            className="h-11 text-base"
            disabled={pending}
            onClick={() => void confirm()}
          >
            {pending ? t('builder.deleting') : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
