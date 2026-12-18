import { ArrowLeftIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { useOnline } from '@/lib/use-online'

/**
 * The frame of every trainer screen: a back link, the title, an optional
 * action next to it, and the content. Trainer screens are online only
 * (CLAUDE.md): without a connection the content is replaced by a notice.
 */
export function TrainerPage({
  title,
  backTo = '/',
  action,
  children,
}: {
  /** Already translated. */
  title: string
  backTo?: string
  action?: ReactNode
  children: ReactNode
}) {
  const { t } = useTranslation()
  const online = useOnline()

  return (
    <main className="flex flex-1 flex-col gap-6 py-6">
      <div className="space-y-3">
        <Button asChild variant="ghost" size="lg" className="-ml-2.5">
          <Link to={backTo}>
            <ArrowLeftIcon aria-hidden />
            {t('common.back')}
          </Link>
        </Button>
        {/* Wraps: on a narrow phone the action drops below a long title. */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="min-w-0 text-3xl font-semibold tracking-tight break-words">
            {title}
          </h1>
          {online && action ? <div className="shrink-0">{action}</div> : null}
        </div>
      </div>
      {online ? (
        children
      ) : (
        <div role="status" className="rounded-lg border px-4 py-3">
          <p className="font-medium">{t('common.offlineTitle')}</p>
          <p className="text-sm text-muted-foreground">{t('common.offline')}</p>
        </div>
      )}
    </main>
  )
}
