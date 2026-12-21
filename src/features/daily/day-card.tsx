import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { DebouncedField } from '@/features/training/debounced-field'
import { formatDecimal } from '@/features/training/set-input'

import type { DailyFields, DailyRow } from './daily-cache'
import {
  formatSleep,
  parseSleepInput,
  parseSteps,
  parseWeightKg,
} from './daily-input'
import { StressPicker } from './stress-picker'

/**
 * One day's four values (spec "Today's card"). Each field is saved on its
 * own as he types (after a short pause, on blur, when the app goes to the
 * background), with only that field: clearing one sends null. Read-only on
 * a future day. The caller gives it a new key per date.
 */
export function DayCard({
  title,
  row,
  readOnly,
  disabled,
  onSave,
}: {
  title: string
  row: DailyRow | null
  readOnly: boolean
  /** Shown but not editable yet (the first load is running). */
  disabled: boolean
  onSave: (fields: DailyFields) => void
}) {
  const { t, i18n } = useTranslation()
  const off = readOnly || disabled
  return (
    <section
      aria-labelledby="day-card-title"
      className="space-y-4 rounded-xl border p-4"
    >
      <h2
        id="day-card-title"
        className="text-lg font-semibold first-letter:uppercase"
      >
        {title}
      </h2>
      {readOnly ? (
        <p className="text-sm text-muted-foreground">
          {t('daily.card.future')}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('daily.card.weight')}>
          <DebouncedField
            value={row?.fasted_weight_kg ?? null}
            parse={parseWeightKg}
            format={(value) => formatDecimal(value, i18n.language)}
            onCommit={(fasted_weight_kg) => onSave({ fasted_weight_kg })}
            label={t('daily.card.weight')}
            placeholder={t('daily.card.weightPlaceholder')}
            invalidMessage={t('daily.card.invalidWeight')}
            inputMode="decimal"
            enterKeyHint="next"
            disabled={off}
          />
        </Field>
        <Field label={t('daily.card.steps')}>
          <DebouncedField
            value={row?.steps ?? null}
            parse={parseSteps}
            format={(value) => (value === null ? '' : String(value))}
            onCommit={(steps) => onSave({ steps })}
            label={t('daily.card.steps')}
            placeholder={t('daily.card.stepsPlaceholder')}
            invalidMessage={t('daily.card.invalidSteps')}
            inputMode="numeric"
            enterKeyHint="next"
            disabled={off}
          />
        </Field>
        <Field label={t('daily.card.sleep')}>
          <DebouncedField
            value={row?.sleep_minutes ?? null}
            parse={parseSleepInput}
            format={formatSleep}
            onCommit={(sleep_minutes) => onSave({ sleep_minutes })}
            label={t('daily.card.sleep')}
            placeholder={t('daily.card.sleepPlaceholder')}
            invalidMessage={t('daily.card.invalidSleep')}
            enterKeyHint="done"
            disabled={off}
          />
        </Field>
      </div>
      <StressPicker
        value={row?.stress ?? null}
        disabled={off}
        onChange={(stress) => onSave({ stress })}
      />
    </section>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <p aria-hidden className="text-sm font-medium">
        {label}
      </p>
      {children}
    </div>
  )
}
