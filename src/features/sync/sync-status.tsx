import {
  AlertTriangleIcon,
  CheckIcon,
  CloudOffIcon,
  UploadIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { errorGroups } from '@/lib/offline/outbox-rules'
import { useOnline } from '@/lib/use-online'
import { cn } from '@/lib/utils'

import { contextLabel, formatShortDate } from './context-label'
import { outbox } from './sync'
import { syncSummary } from './sync-summary'
import { useOutboxEntries } from './use-outbox'

/**
 * The small sync line (in the athlete shell): all saved, N pending,
 * offline, or failed changes.
 */
export function SyncIndicator({ className }: { className?: string }) {
  const { t } = useTranslation()
  const summary = syncSummary(useOutboxEntries(), useOnline())

  let icon = <CheckIcon aria-hidden className="size-4" />
  let text = t('sync.saved')
  let tone = 'text-muted-foreground'
  if (summary.kind === 'failed') {
    icon = <AlertTriangleIcon aria-hidden className="size-4" />
    text = t('sync.failed', { count: summary.count })
    tone = 'text-destructive'
  } else if (summary.kind === 'offline') {
    icon = <CloudOffIcon aria-hidden className="size-4" />
    text =
      summary.count > 0
        ? t('sync.offlinePending', { count: summary.count })
        : t('sync.offline')
  } else if (summary.kind === 'pending') {
    icon = <UploadIcon aria-hidden className="size-4" />
    text = t('sync.pending', { count: summary.count })
    if (summary.reason) text += ` · ${t(`sync.reason.${summary.reason}`)}`
  }

  return (
    <p
      role="status"
      className={cn('flex items-center gap-2 text-sm', tone, className)}
    >
      {icon}
      <span>{text}</span>
    </p>
  )
}

/**
 * The failed changes, one group per session (or per lone row), each with
 * "Reintentar" and "Descartar", labelled by the screen they come from
 * (context-label.ts). `dayName` names a training day from the cached plan.
 */
export function SyncErrors({
  dayName,
}: {
  dayName: (trainingDayId: string) => string | null
}) {
  const { t, i18n } = useTranslation()
  const groups = errorGroups(useOutboxEntries())
  const [busy, setBusy] = useState<string | null>(null)

  if (groups.length === 0) return null

  async function act(key: string, action: (key: string) => Promise<void>) {
    setBusy(key)
    try {
      await action(key)
    } finally {
      setBusy(null)
    }
  }

  return (
    <ul className="space-y-3">
      {groups.map((group) => (
        <li
          key={group.key}
          className="space-y-3 rounded-lg border bg-card border-destructive/40 p-3"
        >
          <p className="font-medium">
            {t('sync.groupTitle', {
              label: contextLabel(group.context, {
                t,
                dayName,
                formatDate: (date) => formatShortDate(date, i18n.language),
              }),
              count: group.entries.length,
            })}
          </p>
          {group.reason ? (
            <p className="text-sm text-destructive">
              {t(`sync.reason.${group.reason}`)}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button
              className="h-11 flex-1 text-base"
              disabled={busy !== null}
              onClick={() => void act(group.key, outbox.retryGroup)}
            >
              {t('sync.retry')}
            </Button>
            <Button
              variant="outline"
              className="h-11 flex-1 text-base"
              disabled={busy !== null}
              onClick={() => void act(group.key, outbox.discardGroup)}
            >
              {t('sync.discard')}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  )
}
