type Positioned = { id: string; position: number }

/** Display order: by position, then by name (es) for equal positions. */
export function sortByPosition<T extends Positioned & { name: string }>(
  rows: readonly T[],
): T[] {
  return [...rows].sort(
    (a, b) => a.position - b.position || a.name.localeCompare(b.name, 'es'),
  )
}

/** The position for a row added at the end of the list. */
export function nextPosition(rows: readonly Positioned[]): number {
  return rows.reduce((max, row) => Math.max(max, row.position + 1), 0)
}

/**
 * The position writes that move `rows[index]` one place up (-1) or down (1).
 * `rows` is in display order. When positions are strictly increasing the two
 * rows swap positions (two writes); otherwise (ties, e.g. rows that all have
 * the default 0) the list is renumbered from 0 and only the rows whose
 * position changes are returned. Empty when the move goes past either end.
 */
export function moveUpdates(
  rows: readonly Positioned[],
  index: number,
  direction: -1 | 1,
): Positioned[] {
  const moving = rows[index]
  const other = rows[index + direction]
  if (!moving || !other) return []

  const strictlyIncreasing = rows.every(
    (row, i) => i === 0 || (rows[i - 1]?.position ?? -Infinity) < row.position,
  )
  if (strictlyIncreasing) {
    return [
      { id: moving.id, position: other.position },
      { id: other.id, position: moving.position },
    ]
  }

  const reordered = rows.map((row) =>
    row === moving ? other : row === other ? moving : row,
  )
  return reordered.flatMap((row, position) =>
    row.position === position ? [] : [{ id: row.id, position }],
  )
}
