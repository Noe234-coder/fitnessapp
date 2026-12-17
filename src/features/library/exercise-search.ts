/**
 * The form of a text used to compare it in a search: lowercase, without
 * accents or other diacritics ("Tracción" → "traccion", "ñ" → "n"), trimmed,
 * with runs of whitespace collapsed to one space.
 */
export function normalizeForSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
}

export type ExerciseFilters = {
  /** Free text; matched against the name, ignoring case and accents. */
  query: string
  /** A movement category id; null shows every category. */
  categoryId: string | null
  /** Archived exercises are hidden unless this is true. */
  showArchived: boolean
}

type SearchableExercise = {
  name: string
  movement_category_id: string | null
  archived_at: string | null
}

/**
 * The exercises to list for the given filters, sorted by name the way a
 * Spanish speaker expects (accents ignored, "ñ" after "n"). A new array; the
 * input is left as it is.
 */
export function visibleExercises<T extends SearchableExercise>(
  rows: readonly T[],
  { query, categoryId, showArchived }: ExerciseFilters,
): T[] {
  const needle = normalizeForSearch(query)
  return rows
    .filter(
      (row) =>
        (showArchived || row.archived_at === null) &&
        (categoryId === null || row.movement_category_id === categoryId) &&
        (needle === '' || normalizeForSearch(row.name).includes(needle)),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
}
