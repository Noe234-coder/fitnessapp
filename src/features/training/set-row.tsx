import { CheckIcon, MessageSquareIcon, Trash2Icon } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { DebouncedField } from './debounced-field'
import type { SetValue } from './improvements'
import type { SetLogRow } from './logs-cache'
import {
  formatDecimal,
  parseNoteInput,
  parseRepsInput,
  parseWeightInput,
} from './set-input'
import type { SetFields } from './training-writes'

const INPUT_CLASS = 'h-12 pl-2.5 text-xl font-semibold tabular-nums'

/**
 * One set of an exercise (spec 2026-12-23 "Workout screen"): its target, the
 * previous numbers (one tap copies them while the set is empty), and inputs
 * for reps, kg and a note. Read-only rows (a future week) show the target
 * only.
 */
export function SetRow({
  setNumber,
  target,
  previous,
  logged,
  isNext,
  readOnly,
  disabled,
  onSave,
  onRemove,
}: {
  setNumber: number
  /** "8–10 · RIR 1–2", or null for an extra set. */
  target: string | null
  /** The previous numbers and their text, "8 × 60" or "S3: 8 × 60". */
  previous: { values: SetValue; text: string } | null
  logged: SetLogRow | null
  /** The first set still to do. */
  isNext: boolean
  readOnly: boolean
  /** Inputs shown but not editable yet (the session is still loading). */
  disabled: boolean
  onSave: (fields: SetFields) => void
  /** Shown on the last extra set only. */
  onRemove?: () => void
}) {
  const { t, i18n } = useTranslation()
  const [noteOpen, setNoteOpen] = useState(false)
  // A copy remounts the inputs, so leftover invalid text gives way to it.
  const [copies, setCopies] = useState(0)
  // What this row saved, which `logged` shows a moment later.
  const saved = useRef<SetFields>({})
  // Once removed, a field's last save (on blur or as the row unmounts)
  // must not bring the set back.
  const removed = useRef(false)
  const save = (fields: SetFields) => {
    if (removed.current) return
    saved.current = { ...saved.current, ...fields }
    onSave(fields)
  }
  const number = (value: number | null) => formatDecimal(value, i18n.language)
  const done = (logged?.reps ?? null) !== null
  const empty = !done && (logged?.weight_kg ?? null) === null
  const showNote = !readOnly && (noteOpen || Boolean(logged?.note))

  function copyPrevious(values: SetValue) {
    // Tapping the button saves a number just typed (blur) before this runs:
    // that number stays, and only what is still empty is filled.
    const reps = saved.current.reps ?? null
    const weight = saved.current.weight_kg ?? null
    const fields: SetFields = {}
    if (reps === null && values.reps !== null) fields.reps = values.reps
    if (weight === null && values.weight_kg !== null) {
      fields.weight_kg = values.weight_kg
    }
    if (Object.keys(fields).length === 0) return
    save(fields)
    setCopies((count) => count + 1)
  }

  return (
    <li className="space-y-2 border-t py-3">
      <div className="flex min-h-9 items-center gap-x-2.5 text-sm">
        <span
          className={cn(
            'flex size-7 shrink-0 items-center justify-center rounded-full border text-sm font-semibold',
            done
              ? 'border-primary bg-primary text-primary-foreground'
              : isNext
                ? 'border-highlight-foreground text-highlight-foreground'
                : 'text-muted-foreground',
          )}
        >
          <span className="sr-only">
            {t('training.session.set', { number: setNumber })}
            {done ? `, ${t('training.session.complete')}` : ''}
          </span>
          {done ? (
            <CheckIcon className="size-4" strokeWidth={3} aria-hidden />
          ) : (
            <span aria-hidden>{setNumber}</span>
          )}
        </span>
        <p className="min-w-0 flex-1 text-muted-foreground">
          {target ?? t('training.session.extra')}
        </p>
        {previous ? (
          empty && !readOnly ? (
            <Button
              type="button"
              className="h-11 shrink-0 bg-highlight px-3 text-sm text-highlight-foreground hover:bg-highlight/80"
              aria-label={t('training.session.copyLabel', {
                number: setNumber,
                value: previous.text,
              })}
              disabled={disabled}
              onClick={() => copyPrevious(previous.values)}
            >
              {t('training.session.copy', { value: previous.text })}
            </Button>
          ) : (
            <p className="shrink-0 text-muted-foreground">
              {t('training.session.lastWeek')} {previous.text}
            </p>
          )
        ) : null}
        {onRemove ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 shrink-0 text-muted-foreground"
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
        ) : null}
      </div>
      {readOnly ? null : (
        <div className="grid grid-cols-[1fr_1fr_auto] items-start gap-2 pl-9.5">
          <DebouncedField
            key={`reps-${copies}`}
            value={logged?.reps ?? null}
            parse={parseRepsInput}
            format={number}
            onCommit={(reps) => save({ reps })}
            label={t('training.session.repsLabel', { number: setNumber })}
            suffix={t('training.session.reps').toLowerCase()}
            className={cn(INPUT_CLASS, 'pr-11')}
            invalidMessage={t('training.session.invalidReps')}
            inputMode="decimal"
            enterKeyHint="next"
            disabled={disabled}
          />
          <DebouncedField
            key={`weight-${copies}`}
            value={logged?.weight_kg ?? null}
            parse={parseWeightInput}
            format={number}
            onCommit={(weight_kg) => save({ weight_kg })}
            label={t('training.session.weightLabel', { number: setNumber })}
            suffix={t('training.session.weight')}
            className={cn(INPUT_CLASS, 'pr-8')}
            invalidMessage={t('training.session.invalidWeight')}
            inputMode="decimal"
            enterKeyHint="done"
            disabled={disabled}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(
              'h-12 w-11',
              showNote ? 'text-highlight-foreground' : 'text-muted-foreground',
            )}
            aria-label={t('training.session.noteLabel', { number: setNumber })}
            aria-pressed={showNote}
            disabled={disabled}
            onClick={() => setNoteOpen((open) => !open)}
          >
            <MessageSquareIcon className="size-5" aria-hidden />
          </Button>
        </div>
      )}
      {showNote ? (
        <div className="pl-9.5">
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
        </div>
      ) : null}
    </li>
  )
}
