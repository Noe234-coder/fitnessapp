import { describe, expect, it } from 'vitest'

import { visibleFoods } from './food-search'

const rows = [
  { id: '1', name: 'Plátano', brand: null, archived_at: null },
  {
    id: '2',
    name: 'Arroz basmati',
    brand: 'Marca Inventada',
    archived_at: null,
  },
  { id: '3', name: 'Avena', brand: null, archived_at: '2026-12-01T00:00:00Z' },
  { id: '4', name: 'Ñame', brand: null, archived_at: null },
  { id: '5', name: 'Nata', brand: null, archived_at: null },
]

describe('visibleFoods', () => {
  it('matches the name ignoring case and accents', () => {
    expect(
      visibleFoods(rows, { query: 'platano', showArchived: false }).map(
        (r) => r.id,
      ),
    ).toEqual(['1'])
  })

  it('matches the brand', () => {
    expect(
      visibleFoods(rows, { query: 'inventada', showArchived: false }).map(
        (r) => r.id,
      ),
    ).toEqual(['2'])
  })

  it('hides archived foods unless asked', () => {
    expect(visibleFoods(rows, { query: 'avena', showArchived: false })).toEqual(
      [],
    )
    expect(
      visibleFoods(rows, { query: 'avena', showArchived: true }).map(
        (r) => r.id,
      ),
    ).toEqual(['3'])
  })

  it('sorts by name in Spanish order', () => {
    expect(
      visibleFoods(rows, { query: '', showArchived: false }).map((r) => r.name),
    ).toEqual(['Arroz basmati', 'Nata', 'Ñame', 'Plátano'])
  })
})
