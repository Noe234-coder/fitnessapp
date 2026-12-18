import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

import { registerCacheUpdates, type CacheUpdates } from './cache-updates'
import { createMemoryOutboxStorage } from './memory-storage'
import { createOutbox } from './outbox'
import {
  applySentRow,
  mergeChange,
  standaloneChange,
  type OutboxChange,
  type OutboxEntry,
} from './outbox-rules'

function harness() {
  let ids = 0
  const outbox = createOutbox({
    storage: createMemoryOutboxStorage(),
    send: async (entry) => ({
      ok: true,
      row: entry.op === 'delete' ? null : { id: 'server', ...entry.patch },
    }),
    isOnline: () => true,
    currentUserId: () => 'a1',
    now: () => 1000,
    newId: () => `entry-${++ids}`,
  })
  return { outbox, queryClient: new QueryClient() }
}

const setLog: OutboxChange = {
  userId: 'a1',
  table: 'set_logs',
  key: { training_session_id: 's1', day_exercise_id: 'de-1', set_number: 1 },
  op: 'upsert',
  patch: { reps: 8 },
  group: 's1',
  context: { kind: 'session', trainingDayId: 'day-1', programWeek: 1 },
}

function daily(date: string, patch: Record<string, unknown>): OutboxChange {
  return standaloneChange({
    userId: 'a1',
    table: 'daily_metrics',
    key: { athlete_id: 'a1', recorded_on: date },
    op: 'upsert',
    patch,
    context: { kind: 'daily', date },
  })
}

function feature(tables: CacheUpdates['tables']) {
  return {
    tables,
    onSent: vi.fn<NonNullable<CacheUpdates['onSent']>>(),
    onFlushed: vi.fn<NonNullable<CacheUpdates['onFlushed']>>(),
  }
}

describe('registerCacheUpdates', () => {
  it('calls only the features whose tables were sent, once per flush', async () => {
    const h = harness()
    const training = feature(['training_sessions', 'set_logs'])
    const dailyFeature = feature(['daily_metrics'])
    registerCacheUpdates(h.outbox, h.queryClient, [training, dailyFeature])

    await h.outbox.enqueue(setLog)
    await h.outbox.flush()

    expect(training.onSent).toHaveBeenCalledTimes(1)
    expect(training.onSent.mock.calls[0]?.[0]).toBe(h.queryClient)
    expect(training.onSent.mock.calls[0]?.[1]).toMatchObject({
      table: 'set_logs',
    })
    expect(training.onSent.mock.calls[0]?.[2]).toMatchObject({ reps: 8 })
    expect(training.onFlushed).toHaveBeenCalledTimes(1)
    expect(dailyFeature.onSent).not.toHaveBeenCalled()
    expect(dailyFeature.onFlushed).not.toHaveBeenCalled()
  })

  it('does not refetch training after a flush that sent only daily rows', async () => {
    const h = harness()
    const training = feature(['training_sessions', 'set_logs'])
    const dailyFeature = feature(['daily_metrics'])
    registerCacheUpdates(h.outbox, h.queryClient, [training, dailyFeature])

    await h.outbox.enqueue(daily('2026-12-12', { steps: 9000 }))
    await h.outbox.flush()

    expect(dailyFeature.onSent).toHaveBeenCalledTimes(1)
    expect(dailyFeature.onFlushed).toHaveBeenCalledTimes(1)
    expect(training.onFlushed).not.toHaveBeenCalled()
  })

  it('stops when the returned function is called', async () => {
    const h = harness()
    const dailyFeature = feature(['daily_metrics'])
    const stop = registerCacheUpdates(h.outbox, h.queryClient, [dailyFeature])
    stop()

    await h.outbox.enqueue(daily('2026-12-12', { steps: 1 }))
    await h.outbox.flush()

    expect(dailyFeature.onSent).not.toHaveBeenCalled()
    expect(dailyFeature.onFlushed).not.toHaveBeenCalled()
  })
})

describe('applySentRow', () => {
  type Row = {
    id: string
    athlete_id: string
    recorded_on: string
    steps: number | null
  }
  const rows: Row[] = [
    { id: 'r1', athlete_id: 'a1', recorded_on: '2026-12-11', steps: 5 },
    { id: 'r2', athlete_id: 'a1', recorded_on: '2026-12-12', steps: 6 },
  ]
  const entry = (change: OutboxChange): OutboxEntry => ({
    ...mergeChange(undefined, change, { id: 'e', now: 1 }),
    seq: 1,
  })

  it('replaces the row with that natural key by the returned row', () => {
    const sent = entry(daily('2026-12-12', { steps: 9 }))
    const returned = { ...rows[1], steps: 9, updated_at: 'x' }
    expect(applySentRow(rows, sent, returned)).toEqual([rows[0], returned])
  })

  it('adds a row the cache did not have', () => {
    const sent = entry(daily('2026-12-13', { steps: 1 }))
    const returned = {
      id: 'r3',
      athlete_id: 'a1',
      recorded_on: '2026-12-13',
      steps: 1,
    }
    expect(applySentRow(rows, sent, returned)).toEqual([...rows, returned])
  })

  it('removes a deleted row', () => {
    const sent = entry({
      ...daily('2026-12-11', {}),
      op: 'delete',
    })
    expect(applySentRow(rows, sent, null)).toEqual([rows[1]])
  })
})
