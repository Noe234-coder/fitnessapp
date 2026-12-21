import { describe, expect, it } from 'vitest'

import { mergeChange, upsertPayload } from '@/lib/offline/outbox-rules'

import { tickChange, untickChange } from './meal-writes'

const target = { userId: 'u1', mealId: 'm1', date: '2026-12-12' }

describe('tickChange', () => {
  it('upserts the meal log on its natural key with the option only', () => {
    expect(tickChange({ ...target, optionId: 'o1' })).toEqual({
      userId: 'u1',
      table: 'meal_logs',
      key: { athlete_id: 'u1', meal_id: 'm1', logged_on: '2026-12-12' },
      op: 'upsert',
      patch: { meal_option_id: 'o1' },
      group: 'meal_logs:u1|m1|2026-12-12',
      context: { kind: 'meals', date: '2026-12-12' },
    })
  })

  it('sends no id: the server creates it', () => {
    const entry = {
      ...mergeChange(undefined, tickChange({ ...target, optionId: null }), {
        id: 'e1',
        now: 1,
      }),
      seq: 1,
    }
    expect(upsertPayload(entry)).toEqual({
      athlete_id: 'u1',
      meal_id: 'm1',
      logged_on: '2026-12-12',
      meal_option_id: null,
    })
  })
})

describe('untickChange', () => {
  it('deletes the meal log by its natural key', () => {
    expect(untickChange(target)).toEqual({
      userId: 'u1',
      table: 'meal_logs',
      key: { athlete_id: 'u1', meal_id: 'm1', logged_on: '2026-12-12' },
      op: 'delete',
      patch: {},
      group: 'meal_logs:u1|m1|2026-12-12',
      context: { kind: 'meals', date: '2026-12-12' },
    })
  })

  it('turns a pending tick into a delete', () => {
    const tick = {
      ...mergeChange(undefined, tickChange({ ...target, optionId: 'o1' }), {
        id: 'e1',
        now: 1,
      }),
      seq: 1,
    }
    const merged = mergeChange(tick, untickChange(target), { id: 'e2', now: 2 })
    expect(merged.op).toBe('delete')
    expect(merged.rowKey).toBe(tick.rowKey)
  })
})
