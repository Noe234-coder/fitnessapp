import { cn } from '@/lib/utils'

export type ChipOption<T> = { value: T; label: string }

type ChoiceChipsProps<T> = {
  label: string
  options: readonly ChipOption<T>[]
  value: T | null
  /** The tapped option, or null when the selected one is tapped again. */
  onChange: (value: T | null) => void
  /** 'wrap': one row of chips; 'list': one full-width option per line. */
  layout?: 'wrap' | 'list'
}

/**
 * One question's answers as tap targets (spec "Answers are tap targets"):
 * tapping an answer selects it, tapping it again clears it.
 */
export function ChoiceChips<T extends string | number>({
  label,
  options,
  value,
  onChange,
  layout = 'wrap',
}: ChoiceChipsProps<T>) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div
        className={cn(
          layout === 'wrap' ? 'flex flex-wrap gap-2' : 'grid gap-2',
        )}
      >
        {options.map((option) => {
          const selected = option.value === value
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(selected ? null : option.value)}
              className={cn(
                'min-h-11 rounded-lg border px-3 py-2 text-base transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                layout === 'list' && 'w-full text-left',
                selected
                  ? 'border-highlight-foreground bg-primary text-primary-foreground'
                  : 'border-input bg-field hover:bg-muted',
              )}
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
