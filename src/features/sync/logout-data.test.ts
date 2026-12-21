import { describe, expect, it } from 'vitest'

import { createDrafts } from '@/lib/offline/drafts'
import {
  createMemoryDraftStorage,
  createMemoryOutboxStorage,
} from '@/lib/offline/memory-storage'
import { createOutbox } from '@/lib/offline/outbox'
import { standaloneChange } from '@/lib/offline/outbox-rules'

import { clearUnsent, countUnsent } from './logout-data'

function harness() {
  let ids = 0
  const outbox = createOutbox({
    storage: createMemoryOutboxStorage(),
    send: async () => ({ ok: true, row: null }),
    isOnline: () => false,
    currentUserId: () => 'a1',
    now: () => 1,
    newId: () => `e-${++ids}`,
  })
  const drafts = createDrafts(createMemoryDraftStorage(), () => 1)
  return { outbox, drafts }
}

const steps = (userId: string) =>
  standaloneChange({
    userId,
    table: 'daily_metrics',
    key: { athlete_id: userId, recorded_on: '2026-12-12' },
    op: 'upsert',
    patch: { steps: 1 },
    context: { kind: 'daily', date: '2026-12-12' },
  })

describe('countUnsent and clearUnsent', () => {
  it("count a user's unsent entries and drafts", async () => {
    const h = harness()
    await h.outbox.enqueue(steps('a1'))
    await h.drafts.saveDraft('a1', 'checkin', '2026-12-08', {})
    await h.drafts.saveDraft('a2', 'checkin', '2026-12-08', {})
    expect(await countUnsent('a1', h)).toBe(2)
  })

  it("clear only that user's entries and drafts", async () => {
    const h = harness()
    await h.outbox.enqueue(steps('a1'))
    await h.outbox.enqueue(steps('a2'))
    await h.drafts.saveDraft('a1', 'checkin', '2026-12-08', {})
    await h.drafts.saveDraft('a2', 'checkin', '2026-12-08', {})
    await clearUnsent('a1', h)
    expect(await countUnsent('a1', h)).toBe(0)
    expect(await countUnsent('a2', h)).toBe(2)
  })

  it('report an unknown count (null) when a storage cannot be read', async () => {
    const h = harness()
    await h.outbox.enqueue(steps('a1'))
    const broken = {
      ...h,
      drafts: {
        ...h.drafts,
        countDraftsFor: () => Promise.reject(new Error('no IndexedDB')),
      },
    }
    expect(await countUnsent('a1', broken)).toBeNull()
  })
})
