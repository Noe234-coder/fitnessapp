import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/auth-context'

import { countUnsent } from './logout-data'
import { clearOfflineDataForLogout, drafts, outbox } from './sync'

/**
 * The logout button (spec "Logout button"). If this user has unsent changes
 * or drafts on the phone, it asks first: logging out here deletes them,
 * together with the persisted cache, so the next person on this phone sees
 * nothing of his. Works offline (the logout itself is local).
 */
export function LogoutButton() {
  const { t } = useTranslation()
  const { user, logout } = useAuth()
  // null: the phone's storage could not be read, so the count is unknown.
  const [unsent, setUnsent] = useState<number | null>(0)
  const [confirming, setConfirming] = useState(false)

  async function finish(userId: string) {
    await clearOfflineDataForLogout(userId)
    logout()
  }

  async function start() {
    if (!user) {
      logout()
      return
    }
    const count = await countUnsent(user.id, { outbox, drafts })
    if (count === null || count > 0) {
      setUnsent(count)
      setConfirming(true)
      return
    }
    await finish(user.id)
  }

  return (
    <>
      <Button
        variant="outline"
        size="lg"
        className="h-11 w-full text-base"
        onClick={() => void start()}
      >
        {t('auth.logout')}
      </Button>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('sync.logout.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {unsent === null
                ? t('sync.logout.descriptionUnknown')
                : t('sync.logout.description', { count: unsent })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 text-base">
              {t('sync.logout.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="h-11 text-base"
              onClick={() => {
                if (user) void finish(user.id)
              }}
            >
              {t('sync.logout.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
