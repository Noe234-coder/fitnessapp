import { describe, expect, it } from 'vitest'

import { normalizeForSearch, visibleExercises } from './exercise-search'

describe('normalizeForSearch', () => {
  it('lowercases', () => {
    expect(normalizeForSearch('Press Banca')).toBe('press banca')
  })

  it('strips accents and diacritics', () => {
    expect(normalizeForSearch('Tracción')).toBe('traccion')
    expect(normalizeForSearch('ÁÉÍÓÚ Ü')).toBe('aeiou u')
    expect(normalizeForSearch('Extensión de cuádriceps')).toBe(
      'extension de cuadriceps',
    )
  })

  it('trims and collapses whitespace', () => {
    expect(normalizeForSearch('  press   banca\t inclinado ')).toBe(
      'press banca inclinado',
    )
  })

  it('returns an empty string for blank input', () => {
    expect(normalizeForSearch('   ')).toBe('')
  })
})

type Row = {
  id: string
  name: string
  movement_category_id: string | null
  archived_at: string | null
}

const rows: Row[] = [
  {
    id: '1',
    name: 'Remo con barra',
    movement_category_id: 'pull',
    archived_at: null,
  },
  {
    id: '2',
    name: 'Press banca',
    movement_category_id: 'push',
    archived_at: null,
  },
  {
    id: '3',
    name: 'Tracción en polea',
    movement_category_id: 'pull',
    archived_at: null,
  },
  {
    id: '4',
    name: 'Abducción de cadera',
    movement_category_id: null,
    archived_at: null,
  },
  {
    id: '5',
    name: 'Press militar',
    movement_category_id: 'push',
    archived_at: '2026-12-01T10:00:00Z',
  },
  {
    id: '6',
    name: 'Ñoqui imaginario',
    movement_category_id: null,
    archived_at: null,
  },
  { id: '7', name: 'Curl', movement_category_id: 'pull', archived_at: null },
]

const all = { query: '', categoryId: null, showArchived: false }
const ids = (list: Row[]) => list.map((row) => row.id)

describe('visibleExercises', () => {
  it('hides archived exercises by default and sorts by name (es)', () => {
    expect(ids(visibleExercises(rows, all))).toEqual([
      '4', // Abducción de cadera
      '7', // Curl
      '6', // Ñoqui imaginario (ñ after n, before o)
      '2', // Press banca
      '1', // Remo con barra
      '3', // Tracción en polea
    ])
  })

  it('shows archived exercises when asked', () => {
    expect(ids(visibleExercises(rows, { ...all, showArchived: true }))).toEqual(
      ['4', '7', '6', '2', '5', '1', '3'],
    )
  })

  it('filters by category; null means every category', () => {
    expect(ids(visibleExercises(rows, { ...all, categoryId: 'pull' }))).toEqual(
      ['7', '1', '3'],
    )
    expect(
      ids(
        visibleExercises(rows, {
          ...all,
          categoryId: 'push',
          showArchived: true,
        }),
      ),
    ).toEqual(['2', '5'])
  })

  it('matches the query ignoring case and accents', () => {
    expect(ids(visibleExercises(rows, { ...all, query: 'traccion' }))).toEqual([
      '3',
    ])
    expect(ids(visibleExercises(rows, { ...all, query: 'PRESS' }))).toEqual([
      '2',
    ])
    expect(ids(visibleExercises(rows, { ...all, query: 'Abducción' }))).toEqual(
      ['4'],
    )
  })

  it('matches a substring anywhere in the name, with spaces collapsed', () => {
    expect(
      ids(visibleExercises(rows, { ...all, query: '  con   barra ' })),
    ).toEqual(['1'])
    expect(ids(visibleExercises(rows, { ...all, query: 'ea' }))).toEqual(['3'])
  })

  it('combines query, category and archived filters', () => {
    expect(
      ids(
        visibleExercises(rows, {
          query: 'press',
          categoryId: 'push',
          showArchived: true,
        }),
      ),
    ).toEqual(['2', '5'])
    expect(
      ids(
        visibleExercises(rows, { ...all, query: 'press', categoryId: 'pull' }),
      ),
    ).toEqual([])
  })

  it('does not modify the input', () => {
    const copy = rows.map((row) => ({ ...row }))
    visibleExercises(rows, all)
    expect(rows).toEqual(copy)
  })
})
