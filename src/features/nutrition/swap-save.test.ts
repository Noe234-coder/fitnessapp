import { describe, expect, it } from 'vitest'

import { planSwapSave } from './swap-save'

const active = { id: 's2', archived_at: null }
const archived = { id: 's2', archived_at: '2026-12-01T00:00:00Z' }

describe('planSwapSave', () => {
  it('inserts a new pair and updates an edited one in place', () => {
    expect(planSwapSave(null, null)).toEqual({ kind: 'insert' })
    expect(planSwapSave('s1', null)).toEqual({ kind: 'update', id: 's1' })
    expect(planSwapSave('s1', { id: 's1', archived_at: null })).toEqual({
      kind: 'update',
      id: 's1',
    })
  })

  it('refuses a pair that already has an active swap', () => {
    expect(planSwapSave(null, active)).toEqual({ kind: 'exists' })
    expect(planSwapSave('s1', active)).toEqual({ kind: 'exists' })
  })

  it('restores an archived pair, archiving the edited swap', () => {
    expect(planSwapSave(null, archived)).toEqual({
      kind: 'restore',
      archiveId: null,
    })
    expect(planSwapSave('s1', archived)).toEqual({
      kind: 'restore',
      archiveId: 's1',
    })
  })
})
