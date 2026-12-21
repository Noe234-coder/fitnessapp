import { describe, expect, it } from 'vitest'

import {
  applyOverlay,
  mergeChange,
  upsertPayload,
  type OutboxEntry,
} from '@/lib/offline/outbox-rules'

import {
  checkinChange,
  measurementChange,
  measurementDelete,
} from './checkin-writes'

describe('checkinChange', () => {
  it('upserts on (athlete_id, week_starts_on) with the answered fields only', () => {
    const change = checkinChange('u1', '2026-12-07', {
      energy: 'high',
      satiety: 3,
    })
    expect(change).toEqual({
      userId: 'u1',
      table: 'weekly_checkins',
      key: { athlete_id: 'u1', week_starts_on: '2026-12-07' },
      op: 'upsert',
      patch: { energy: 'high', satiety: 3 },
      group: 'weekly_checkins:u1|2026-12-07',
      context: { kind: 'checkin', weekStartsOn: '2026-12-07' },
    })
  })

  it('sends the key and the patch, no id', () => {
    const change = checkinChange('u1', '2026-12-07', { energy: 'low' })
    expect(upsertPayload({ ...change, seq: 1 } as OutboxEntry)).toEqual({
      athlete_id: 'u1',
      week_starts_on: '2026-12-07',
      energy: 'low',
    })
  })
})

describe('measurement changes', () => {
  it('upserts on (athlete_id, measured_on)', () => {
    expect(measurementChange('u1', '2026-12-18', { neck_cm: 38 })).toEqual({
      userId: 'u1',
      table: 'body_measurements',
      key: { athlete_id: 'u1', measured_on: '2026-12-18' },
      op: 'upsert',
      patch: { neck_cm: 38 },
      group: 'body_measurements:u1|2026-12-18',
      context: { kind: 'measurements', date: '2026-12-18' },
    })
  })

  it('deletes by natural key', () => {
    expect(measurementDelete('u1', '2026-12-18')).toMatchObject({
      table: 'body_measurements',
      key: { athlete_id: 'u1', measured_on: '2026-12-18' },
      op: 'delete',
      patch: {},
      group: 'body_measurements:u1|2026-12-18',
    })
  })
})

describe('a first check-in sent offline', () => {
  it('appears as a row through the overlay before any server data', () => {
    const entry = {
      ...mergeChange(
        undefined,
        checkinChange('u1', '2026-12-07', { energy: 'high' }),
        {
          id: 'e1',
          now: 0,
        },
      ),
      seq: 1,
    } as OutboxEntry
    const rows = applyOverlay<{
      week_starts_on: string
      energy: string | null
    }>([], [entry], 'weekly_checkins')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      week_starts_on: '2026-12-07',
      energy: 'high',
    })
  })
})
