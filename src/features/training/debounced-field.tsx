import { useEffect, useId, useRef, useState, type ComponentProps } from 'react'

import { cn } from '@/lib/utils'

import type { ParseResult } from './set-input'

/** How long typing pauses before a field is saved (spec: ~500 ms). */
export const SAVE_DELAY_MS = 500

type FieldProps<T> = {
  /** The value shown: server data with the pending changes on top. */
  value: T | null
  parse: (text: string) => ParseResult<T>
  format: (value: T | null) => string
  /** Called with a valid value that differs from `value`. */
  onCommit: (value: T | null) => void
  label: string
  /** Shown (and announced) while the text is not a valid value. */
  invalidMessage: string
  multiline?: boolean
  /** The unit, always visible at the end of a one-line field. */
  suffix?: string
} & Pick<
  ComponentProps<'input'>,
  | 'inputMode'
  | 'placeholder'
  | 'className'
  | 'autoFocus'
  | 'enterKeyHint'
  | 'disabled'
>

/**
 * An input saved as the athlete types: after a short pause, on blur, when
 * the app goes to the background, and when the screen closes, so nothing
 * typed is lost. Invalid text is shown as such and never saved. While the
 * athlete has unsaved text, newer data from the server does not replace it.
 */
export function DebouncedField<T>({
  value,
  parse,
  format,
  onCommit,
  label,
  invalidMessage,
  multiline = false,
  suffix,
  className,
  ...inputProps
}: FieldProps<T>) {
  const errorId = useId()
  const [text, setText] = useState(() => format(value))
  const [seen, setSeen] = useState(value)
  const [dirty, setDirty] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const textRef = useRef(text)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef({ value, parse, onCommit })

  // New data for this field (another device, a sync): shown unless the
  // athlete is typing, or it is what he typed ("11.5" stays "11.5").
  if (!Object.is(value, seen)) {
    setSeen(value)
    const current = parse(text)
    if (!dirty && !(current.ok && Object.is(current.value, value))) {
      setText(format(value))
    }
  }

  function commit() {
    if (timer.current !== null) {
      clearTimeout(timer.current)
      timer.current = null
    }
    const parsed = latest.current.parse(textRef.current)
    if (!parsed.ok) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    setDirty(false)
    if (!Object.is(parsed.value, latest.current.value)) {
      latest.current.onCommit(parsed.value)
    }
  }

  const commitRef = useRef(commit)
  useEffect(() => {
    latest.current = { value, parse, onCommit }
    commitRef.current = commit
  })

  useEffect(() => {
    const flushPending = () => {
      if (timer.current !== null) commitRef.current()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushPending()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', flushPending)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', flushPending)
      // Leaving the screen within the pause still saves.
      flushPending()
    }
  }, [])

  function change(next: string) {
    textRef.current = next
    setText(next)
    setDirty(true)
    if (invalid && parse(next).ok) setInvalid(false)
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = setTimeout(() => commitRef.current(), SAVE_DELAY_MS)
  }

  const shared = {
    'aria-label': label,
    'aria-invalid': invalid || undefined,
    'aria-describedby': invalid ? errorId : undefined,
    value: text,
    onBlur: () => {
      if (timer.current !== null || invalid) commit()
    },
    className: cn(
      'w-full rounded-lg border border-input bg-background px-2 text-base outline-none placeholder:text-muted-foreground disabled:opacity-50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20',
      multiline ? 'min-h-20 py-2' : 'h-11',
      className,
    ),
  }

  return (
    <div className="min-w-0 space-y-1">
      {multiline ? (
        <textarea
          {...shared}
          placeholder={inputProps.placeholder}
          disabled={inputProps.disabled}
          onChange={(event) => change(event.target.value)}
        />
      ) : (
        <div className="relative">
          <input
            {...shared}
            {...inputProps}
            type="text"
            autoComplete="off"
            onChange={(event) => change(event.target.value)}
          />
          {suffix ? (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-sm text-muted-foreground"
            >
              {suffix}
            </span>
          ) : null}
        </div>
      )}
      {invalid ? (
        <p id={errorId} role="alert" className="text-xs text-destructive">
          {invalidMessage}
        </p>
      ) : null}
    </div>
  )
}
