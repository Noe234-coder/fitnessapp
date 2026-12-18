import { useContext, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Dialog, DialogClose } from '@/components/ui/dialog'

import { PendingDialogContext } from './pending-dialog-context'

/**
 * A Dialog that ignores close requests while the form inside it reports a
 * running save (useDialogPending), like NameDialog in the builder: closing
 * mid-save would lose the save's error, and reopening could send it twice.
 */
export function PendingDialog({
  open,
  onOpenChange,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}) {
  const [pending, setPending] = useState(false)
  const state = useMemo(() => ({ pending, setPending }), [pending])
  function changeOpen(next: boolean) {
    if (!pending) onOpenChange(next)
  }
  return (
    <PendingDialogContext.Provider value={state}>
      <Dialog open={open} onOpenChange={changeOpen}>
        {children}
      </Dialog>
    </PendingDialogContext.Provider>
  )
}

/** The footer's Cancel button, disabled while the save runs. */
export function DialogCancelButton() {
  const { t } = useTranslation()
  const { pending } = useContext(PendingDialogContext)
  return (
    <DialogClose asChild>
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 text-base"
        disabled={pending}
      >
        {t('nutrition.cancel')}
      </Button>
    </DialogClose>
  )
}
