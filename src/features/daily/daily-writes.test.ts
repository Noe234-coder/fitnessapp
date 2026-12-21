import { describe, expect, it } from 'vitest'

import { mergeChange, upsertPayload } from '@/lib/offline/outbox-rules'

import { metricsChange } from './daily-writes'

describe('metricsChange', () => {
  it('upserts the day on its natural key with the changed field only', () => {
    expect(
      metricsChange({
        userId: 'u1',
        date: '2026-12-12',
        fields: { steps: 9000 },
      }),
    ).toEqual({
      userId: 'u1',
      table: 'daily_metrics',
      key: { athlete_id: 'u1', recorded_on: '2026-12-12' },
      op: 'upsert',
      patch: { steps: 9000 },
      group: 'daily_metrics:u1|2026-12-12',
      context: { kind: 'daily', date: '2026-12-12' },
    })
  })

  it('sends a cleared field as null, never a delete', () => {
    const change = metricsChange({
      userId: 'u1',
      date: '2026-12-12',
      fields: { stress: null },
    })
    expect(change.op).toBe('upsert')
    expect(change.patch).toEqual({ stress: null })
  })

  it('merges two fields typed offline into one entry without an id', () => {
    const first = {
      ...mergeChange(
        undefined,
        metricsChange({
          userId: 'u1',
          date: '2026-12-12',
          fields: { fasted_weight_kg: 80.5 },
        }),
        { id: 'e1', now: 1 },
      ),
      seq: 1,
    }
    const merged = {
      ...mergeChange(
        first,
        metricsChange({
          userId: 'u1',
          date: '2026-12-12',
          fields: { steps: 9000 },
        }),
        { id: 'e2', now: 2 },
      ),
      seq: 1,
    }
    expect(upsertPayload(merged)).toEqual({
      athlete_id: 'u1',
      recorded_on: '2026-12-12',
      fasted_weight_kg: 80.5,
      steps: 9000,
    })
  })
})
