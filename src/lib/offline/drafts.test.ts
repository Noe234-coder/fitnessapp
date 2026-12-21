import { describe, expect, it } from 'vitest'

import { createDrafts } from './drafts'
import { createMemoryDraftStorage } from './memory-storage'

function harness() {
  let clock = 100
  const drafts = createDrafts(createMemoryDraftStorage(), () => clock++)
  return drafts
}

describe('createDrafts', () => {
  it('saves, reads, overwrites and deletes a draft', async () => {
    const drafts = harness()
    expect(await drafts.getDraft('a1', 'checkin', '2026-12-08')).toBe(undefined)
    await drafts.saveDraft('a1', 'checkin', '2026-12-08', { energy: 'high' })
    expect(await drafts.getDraft('a1', 'checkin', '2026-12-08')).toEqual({
      energy: 'high',
    })
    await drafts.saveDraft('a1', 'checkin', '2026-12-08', { energy: 'low' })
    expect(await drafts.getDraft('a1', 'checkin', '2026-12-08')).toEqual({
      energy: 'low',
    })
    expect(await drafts.countDraftsFor('a1')).toBe(1)
    await drafts.deleteDraft('a1', 'checkin', '2026-12-08')
    expect(await drafts.getDraft('a1', 'checkin', '2026-12-08')).toBe(undefined)
    expect(await drafts.countDraftsFor('a1')).toBe(0)
  })

  it("keeps each user's, kind's and key's draft apart", async () => {
    const drafts = harness()
    await drafts.saveDraft('a1', 'checkin', '2026-12-08', { a: 1 })
    await drafts.saveDraft('a1', 'checkin', '2026-12-15', { a: 2 })
    await drafts.saveDraft('a1', 'measurements', '2026-12-08', { a: 3 })
    await drafts.saveDraft('a2', 'checkin', '2026-12-08', { a: 4 })
    expect(await drafts.getDraft('a2', 'checkin', '2026-12-08')).toEqual({
      a: 4,
    })
    expect(await drafts.countDraftsFor('a1')).toBe(3)

    await drafts.clearDraftsFor('a1')
    expect(await drafts.countDraftsFor('a1')).toBe(0)
    expect(await drafts.countDraftsFor('a2')).toBe(1)
  })

  it('stores a copy: later changes to the object are not saved', async () => {
    const drafts = harness()
    const data = { energy: 'high' }
    await drafts.saveDraft('a1', 'checkin', 'w', data)
    data.energy = 'low'
    expect(await drafts.getDraft('a1', 'checkin', 'w')).toEqual({
      energy: 'high',
    })
  })
})
