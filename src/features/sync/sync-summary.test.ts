import { describe, expect, it } from 'vitest'

import { mergeChange, type OutboxEntry } from '@/lib/offline/outbox-rules'

import { syncSummary } from './sync-summary'

function entry(extra: Partial<OutboxEntry> = {}): OutboxEntry {
  const base = mergeChange(
    undefined,
    {
      userId: 'a1',
      table: 'set_logs',
      key: { training_session_id: 's', day_exercise_id: 'd', set_number: 1 },
      op: 'upsert',
      patch: { reps: 8 },
      group: 's',
      context: { kind: 'session', trainingDayId: 'day', programWeek: 1 },
    },
    { id: 'e', now: 1 },
  )
  return { ...base, seq: 1, ...extra }
}

describe('syncSummary', () => {
  it('is saved with nothing pending, online', () => {
    expect(syncSummary([], true)).toEqual({ kind: 'saved' })
  })

  it('counts pending changes, with the last retryable error', () => {
    expect(syncSummary([entry(), entry()], true)).toEqual({
      kind: 'pending',
      count: 2,
      reason: null,
    })
    expect(syncSummary([entry({ lastError: 'network' })], true)).toEqual({
      kind: 'pending',
      count: 1,
      reason: 'network',
    })
  })

  it('says offline, with what is stored on the phone', () => {
    expect(syncSummary([entry()], false)).toEqual({ kind: 'offline', count: 1 })
    expect(syncSummary([], false)).toEqual({ kind: 'offline', count: 0 })
  })

  it('puts failed changes first', () => {
    expect(
      syncSummary(
        [entry({ status: 'failed', lastError: 'rls' }), entry()],
        false,
      ),
    ).toEqual({ kind: 'failed', count: 1 })
  })
})
