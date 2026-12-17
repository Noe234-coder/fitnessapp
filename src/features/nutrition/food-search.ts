import { normalizeForSearch } from '@/features/library/exercise-search'

type SearchableFood = {
  name: string
  brand: string | null
  archived_at: string | null
}

/**
 * The foods to list for a search: the name or the brand matches, ignoring
 * case and accents; archived foods hidden unless `showArchived`. Sorted by
 * name the way a Spanish speaker expects. A new array.
 */
export function visibleFoods<T extends SearchableFood>(
  rows: readonly T[],
  { query, showArchived }: { query: string; showArchived: boolean },
): T[] {
  const needle = normalizeForSearch(query)
  return rows
    .filter(
      (row) =>
        (showArchived || row.archived_at === null) &&
        (needle === '' ||
          normalizeForSearch(row.name).includes(needle) ||
          normalizeForSearch(row.brand ?? '').includes(needle)),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
}
