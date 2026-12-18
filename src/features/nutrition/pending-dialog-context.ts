import { createContext, useContext, useEffect } from 'react'

export type PendingDialogState = {
  pending: boolean
  setPending: (pending: boolean) => void
}

export const PendingDialogContext = createContext<PendingDialogState>({
  pending: false,
  setPending: () => {},
})

/**
 * Tells the enclosing PendingDialog that a save is running, so it cannot
 * be closed (Esc, overlay, Cancel) until the save ends.
 */
export function useDialogPending(pending: boolean) {
  const { setPending } = useContext(PendingDialogContext)
  useEffect(() => {
    setPending(pending)
    return () => setPending(false)
  }, [pending, setPending])
}
