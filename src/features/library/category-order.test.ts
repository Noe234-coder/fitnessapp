import { describe, expect, it } from 'vitest'

import { moveUpdates, nextPosition, sortByPosition } from './category-order'

const row = (id: string, position: number, name = id) => ({
  id,
  position,
  name,
})

describe('sortByPosition', () => {
  it('orders by position, then by name (es)', () => {
    const rows = [
      row('c', 2),
      row('b', 0, 'Tracción'),
      row('a', 0, 'Empuje'),
      row('d', 1),
    ]
    expect(sortByPosition(rows).map((r) => r.id)).toEqual(['a', 'b', 'd', 'c'])
  })

  it('does not modify the input', () => {
    const rows = [row('b', 1), row('a', 0)]
    sortByPosition(rows)
    expect(rows.map((r) => r.id)).toEqual(['b', 'a'])
  })
})

describe('nextPosition', () => {
  it('is 0 for an empty list and max + 1 otherwise', () => {
    expect(nextPosition([])).toBe(0)
    expect(nextPosition([row('a', 3), row('b', 7), row('c', 1)])).toBe(8)
  })
})

describe('moveUpdates', () => {
  const ordered = [row('a', 0), row('b', 1), row('c', 2)]

  it('swaps the two positions when moving down', () => {
    expect(moveUpdates(ordered, 0, 1)).toEqual([
      { id: 'a', position: 1 },
      { id: 'b', position: 0 },
    ])
  })

  it('swaps the two positions when moving up, keeping gaps', () => {
    const gapped = [row('a', 2), row('b', 5), row('c', 9)]
    expect(moveUpdates(gapped, 2, -1)).toEqual([
      { id: 'c', position: 5 },
      { id: 'b', position: 9 },
    ])
  })

  it('does nothing past either end', () => {
    expect(moveUpdates(ordered, 0, -1)).toEqual([])
    expect(moveUpdates(ordered, 2, 1)).toEqual([])
    expect(moveUpdates(ordered, 5, 1)).toEqual([])
  })

  it('renumbers from 0 when positions are not strictly increasing', () => {
    // Rows with equal positions (e.g. all 0) cannot be swapped.
    const tied = [row('a', 0), row('b', 0), row('c', 0)]
    // New order b, a, c: b keeps 0.
    expect(moveUpdates(tied, 1, -1)).toEqual([
      { id: 'a', position: 1 },
      { id: 'c', position: 2 },
    ])
  })

  it('sends only the rows whose position changes when renumbering', () => {
    const tied = [row('a', 0), row('b', 1), row('c', 1), row('d', 3)]
    // New order a, c, b, d → 0, 1, 2, 3: only b changes.
    expect(moveUpdates(tied, 2, -1)).toEqual([{ id: 'b', position: 2 }])
  })
})
