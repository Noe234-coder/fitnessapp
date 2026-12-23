import { useId, useRef, useState, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'

import type { ParseResult } from '@/features/training/set-input'
import { cn } from '@/lib/utils'

import { reviewErrorKey } from './review-errors'

/**
 * A value the trainer corrects in place (spec "Corrections"): saved on blur
 * or Enter when it is valid and differs from the stored value. Clearing the
 * field saves null. A failed save shows why and puts the stored value back;
 * Escape cancels the edit.
 */
export function CorrectionField<T>({
  value,
  parse,
  format,
  onSave,
  label,
  className,
  inputMode,
  placeholder,
}: {
  /** The stored value. */
  value: T | null
  parse: (text: string) => ParseResult<T>
  format: (value: T | null) => string
  onSave: (value: T | null) => Promise<void>
  /** Already translated; read by screen readers. */
  label: string
  className?: string
  placeholder?: string
  inputMode?: ComponentProps<'input'>['inputMode']
}) {
  const { t } = useTranslation()
  const messageId = useId()
  const [text, setText] = useState(() => format(value))
  const [seen, setSeen] = useState(value)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  // Escape blurs the input; the blur must not save what was typed.
  const cancelled = useRef(false)

  // Newer stored data (after a save or a refetch) replaces the text unless
  // the trainer is typing.
  if (!Object.is(value, seen)) {
    setSeen(value)
    if (!editing) setText(format(value))
  }

  async function commit() {
    setEditing(false)
    if (cancelled.current) {
      cancelled.current = false
      setText(format(value))
      setMessage(null)
      return
    }
    const parsed = parse(text)
    if (!parsed.ok) {
      setMessage(t('review.invalidValue'))
      return
    }
    setMessage(null)
    if (Object.is(parsed.value, value)) {
      setText(format(value))
      return
    }
    setSaving(true)
    try {
      await onSave(parsed.value)
    } catch (error) {
      setText(format(value))
      setMessage(
        t('review.saveError', {
          reason: t(reviewErrorKey(error)),
        }),
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-w-0">
      <input
        type="text"
        autoComplete="off"
        aria-label={label}
        aria-invalid={message !== null || undefined}
        aria-describedby={message ? messageId : undefined}
        inputMode={inputMode}
        placeholder={placeholder}
        value={text}
        disabled={saving}
        onFocus={() => setEditing(true)}
        onChange={(event) => {
          setEditing(true)
          setText(event.target.value)
        }}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') {
            cancelled.current = true
            event.currentTarget.blur()
          }
        }}
        className={cn(
          'h-10 w-full min-w-0 rounded-md border border-transparent bg-transparent px-1.5 text-base outline-none placeholder:text-muted-foreground/60 hover:border-input focus-visible:border-ring focus-visible:bg-background focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 aria-invalid:border-destructive',
          className,
        )}
      />
      {message ? (
        <p id={messageId} role="alert" className="text-xs text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  )
}
