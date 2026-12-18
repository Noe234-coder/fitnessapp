import { MessageSquareIcon, Trash2Icon } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { DebouncedField } from './debounced-field'
import type { SetLogRow } from './logs-cache'
import {
  formatDecimal,
  parseNoteInput,
  parseRepsInput,
  parseWeightInput,
} from './set-input'
import type { SetFields } from './training-writes'

/**
 * One set of an exercise (spec "Day / session screen"): its target, last
 * week's numbers, and inputs for reps, kg and a note. Read-only rows (a
 * future week) show the target only.
 */
export function SetRow({
  setNumber,
  target,
  lastWeek,
  logged,
  readOnly,
  disabled,
  onSave,
  onRemove,
}: {
  setNumber: number
  /** "8–10 · RIR 1–2", or null for an extra set. */
  target: string | null
  /** "8 × 60" or "S3: 8 × 60", or null. */
  lastWeek: string | null
  logged: SetLogRow | null
  readOnly: boolean
  /** Inputs shown but not editable yet (the session is still loading). */
  disabled: boolean
  onSave: (fields: SetFields) => void
  /** Shown on the last extra set only. */
  onRemove?: () => void
}) {
  const { t, i18n } = useTranslation()
  const [noteOpen, setNoteOpen] = useState(false)
  // Once removed, a field's last save (on blur or as the row unmounts)
  // must not bring the set back.
  const removed = useRef(false)
  const save = (fields: SetFields) => {
    if (!removed.current) onSave(fields)
  }
  const number = (value: number | null) => formatDecimal(value, i18n.language)
  const showNote = !readOnly && (noteOpen || Boolean(logged?.note))

  return (
    <li className="space-y-2 border-t py-3 first:border-t-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
        <p>
          <span className="font-medium">
            {t('training.session.set', { number: setNumber })}
          </span>
          <span className="text-muted-foreground">
            {' · '}
            {target ?? t('training.session.extra')}
          </span>
        </p>
        {lastWeek ? (
          <p className="text-muted-foreground">
            {t('training.session.lastWeek')}: {lastWeek}
          </p>
        ) : null}
      </div>
      {readOnly ? null : (
        <div className="grid grid-cols-[1fr_1fr_auto_auto] items-start gap-2">
          <DebouncedField
            value={logged?.reps ?? null}
            parse={parseRepsInput}
            format={number}
            onCommit={(reps) => save({ reps })}
            label={t('training.session.repsLabel', { number: setNumber })}
            placeholder={t('training.session.reps')}
            invalidMessage={t('training.session.invalidReps')}
            inputMode="decimal"
            enterKeyHint="next"
            disabled={disabled}
          />
          <DebouncedField
            value={logged?.weight_kg ?? null}
            parse={parseWeightInput}
            format={number}
            onCommit={(weight_kg) => save({ weight_kg })}
            label={t('training.session.weightLabel', { number: setNumber })}
            placeholder={t('training.session.weight')}
            invalidMessage={t('training.session.invalidWeight')}
            inputMode="decimal"
            enterKeyHint="done"
            disabled={disabled}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn('size-11', showNote ? 'text-primary' : null)}
            aria-label={t('training.session.noteLabel', { number: setNumber })}
            aria-pressed={showNote}
            disabled={disabled}
            onClick={() => setNoteOpen((open) => !open)}
          >
            <MessageSquareIcon className="size-5" aria-hidden />
          </Button>
          {onRemove ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11"
              aria-label={t('training.session.removeSet', {
                number: setNumber,
              })}
              disabled={disabled}
              onClick={() => {
                removed.current = true
                onRemove()
              }}
            >
              <Trash2Icon className="size-5" aria-hidden />
            </Button>
          ) : (
            <span className="size-11" aria-hidden />
          )}
        </div>
      )}
      {showNote ? (
        <DebouncedField
          value={logged?.note ?? null}
          parse={parseNoteInput}
          format={(note) => note ?? ''}
          onCommit={(note) => save({ note })}
          label={t('training.session.noteLabel', { number: setNumber })}
          placeholder={t('training.session.notePlaceholder')}
          invalidMessage={t('training.session.invalidNote')}
          autoFocus={noteOpen && !logged?.note}
          disabled={disabled}
        />
      ) : null}
    </li>
  )
}
