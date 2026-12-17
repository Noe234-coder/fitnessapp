import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { FormError } from '@/features/auth/form-fields'

import { nutritionErrorKey } from './nutrition-errors'

/**
 * Confirms a non-destructive action (activate, archive). It stays open
 * while the action runs and shows its error in place instead of closing.
 */
export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  pendingLabel,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  confirmLabel: string
  pendingLabel: string
  onConfirm: () => Promise<unknown>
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
        {error !== null ? (
          <FormError>{t(nutritionErrorKey(error))}</FormError>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11 text-base" disabled={pending}>
            {t('nutrition.cancel')}
          </AlertDialogCancel>
          <Button
            type="button"
            className="h-11 text-base"
            disabled={pending}
            onClick={() => void confirm()}
          >
            {pending ? pendingLabel : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
