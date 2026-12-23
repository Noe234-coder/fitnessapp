import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { TextField } from '@/features/auth/form-fields'

import { visibleFoods } from './food-search'
import type { Food } from './nutrition-api'

/** How many matches the picker lists at once. */
const MAX_RESULTS = 30

/**
 * Picks one food by searching his library (about 330 foods: a plain select
 * would be too long on a phone). Archived foods are not offered, but an
 * archived food already chosen still shows its name.
 */
export function FoodPicker({
  label,
  foods,
  value,
  onChange,
  error,
}: {
  label: string
  foods: readonly Food[]
  /** The chosen food's id, or '' for none. */
  value: string
  onChange: (foodId: string) => void
  /** Already translated. */
  error?: string | null
}) {
  const { t } = useTranslation()
  const labelId = useId()
  const errorId = `${labelId}-error`
  const selected = foods.find((food) => food.id === value) ?? null
  const [searching, setSearching] = useState(selected === null)
  const [query, setQuery] = useState('')

  const matches = visibleFoods(foods, { query, showArchived: false })

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      aria-describedby={error ? errorId : undefined}
      className="space-y-1.5"
    >
      <span id={labelId} className="text-sm font-medium">
        {label}
      </span>
      {selected && !searching ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2">
          <span className="min-w-0 break-words">
            {selected.archived_at === null
              ? selected.name
              : t('nutrition.foods.archivedName', { name: selected.name })}
          </span>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 shrink-0 text-base"
            onClick={() => setSearching(true)}
          >
            {t('nutrition.picker.change')}
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <TextField
            label={t('nutrition.picker.search')}
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {matches.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t('nutrition.picker.noResults')}
            </p>
          ) : (
            <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border bg-card">
              {matches.slice(0, MAX_RESULTS).map((food) => (
                <li key={food.id}>
                  <button
                    type="button"
                    className="flex min-h-11 w-full flex-col items-start justify-center px-3 py-2 text-left text-base outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                    onClick={() => {
                      onChange(food.id)
                      setSearching(false)
                      setQuery('')
                    }}
                  >
                    <span>{food.name}</span>
                    {food.brand ? (
                      <span className="text-sm text-muted-foreground">
                        {food.brand}
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {matches.length > MAX_RESULTS ? (
            <p className="text-sm text-muted-foreground">
              {t('nutrition.picker.more', {
                count: matches.length - MAX_RESULTS,
              })}
            </p>
          ) : null}
          {selected ? (
            <Button
              type="button"
              variant="ghost"
              size="lg"
              className="h-11 text-base"
              onClick={() => setSearching(false)}
            >
              {t('nutrition.picker.keep', { name: selected.name })}
            </Button>
          ) : null}
        </div>
      )}
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
