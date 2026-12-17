import { describe, expect, it } from 'vitest'

import { toAthleteList } from './athlete-list'

describe('toAthleteList', () => {
  it('joins each linked athlete to his profile name', () => {
    expect(
      toAthleteList(
        'trainer',
        ['a1', 'a2'],
        [
          { id: 'a2', full_name: 'Bea' },
          { id: 'a1', full_name: 'Ana' },
        ],
      ),
    ).toEqual([
      { id: 'a1', fullName: 'Ana', isSelf: false },
      { id: 'a2', fullName: 'Bea', isSelf: false },
    ])
  })

  it('puts the trainer himself first, then sorts by name (Spanish order)', () => {
    expect(
      toAthleteList(
        'trainer',
        ['a1', 'a2', 'trainer', 'a3'],
        [
          { id: 'a1', full_name: 'Óscar' },
          { id: 'a2', full_name: 'nacho' },
          { id: 'trainer', full_name: 'Zoe' },
          { id: 'a3', full_name: 'Álvaro' },
        ],
      ).map((row) => row.id),
    ).toEqual(['trainer', 'a3', 'a2', 'a1'])
  })

  it('keeps an athlete whose profile has no name (or was not returned), last', () => {
    expect(
      toAthleteList(
        'trainer',
        ['a1', 'a2', 'a3'],
        [
          { id: 'a1', full_name: null },
          { id: 'a2', full_name: 'Bea' },
          { id: 'a3', full_name: '  ' },
        ],
      ),
    ).toEqual([
      { id: 'a2', fullName: 'Bea', isSelf: false },
      { id: 'a1', fullName: null, isSelf: false },
      { id: 'a3', fullName: null, isSelf: false },
    ])
    expect(toAthleteList('trainer', ['a9'], [])).toEqual([
      { id: 'a9', fullName: null, isSelf: false },
    ])
  })

  it('lists an athlete once even with duplicate ids', () => {
    expect(
      toAthleteList('trainer', ['a1', 'a1'], [{ id: 'a1', full_name: 'Ana' }]),
    ).toHaveLength(1)
  })
})
