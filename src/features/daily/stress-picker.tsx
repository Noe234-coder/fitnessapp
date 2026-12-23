import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

const VALUES = Array.from({ length: 11 }, (_, value) => value)

/**
 * Stress from 0 to 10 as 11 tap targets (spec "Today's card"); tapping the
 * selected value again clears it.
 */
export function StressPicker({
  value,
  disabled,
  onChange,
}: {
  value: number | null
  disabled: boolean
  onChange: (value: number | null) => void
}) {
  const { t } = useTranslation()
  const labelId = useId()
  const hintId = useId()
  return (
    <div className="space-y-1.5">
      <p id={labelId} className="text-sm font-medium">
        {t('daily.card.stress')}
      </p>
      <div
        role="group"
        aria-labelledby={labelId}
        aria-describedby={hintId}
        className="grid grid-cols-6 gap-1.5"
      >
        {VALUES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            aria-label={t('daily.card.stressValue', { value: option })}
            disabled={disabled}
            className={cn(
              'h-11 rounded-lg border text-base font-medium tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50',
              value === option
                ? 'border-highlight-foreground bg-primary text-primary-foreground'
                : 'bg-field hover:bg-muted',
            )}
            onClick={() => onChange(value === option ? null : option)}
          >
            {option}
          </button>
        ))}
      </div>
      <p id={hintId} className="text-xs text-muted-foreground">
        {t('daily.card.stressHint')}
      </p>
    </div>
  )
}
