import { describe, expect, it } from 'vitest'

import {
  mergeChange,
  type OutboxChange,
  type OutboxEntry,
} from '@/lib/offline/outbox-rules'

import {
  applySentMealLog,
  overlayMealLogs,
  type MealLogRow,
  type MealLogsData,
} from './meal-logs-cache'
import { tickChange, untickChange } from './meal-writes'

function entry(change: OutboxChange, seq = 1): OutboxEntry {
  return { ...mergeChange(undefined, change, { id: `e${seq}`, now: 1 }), seq }
}

const breakfast: MealLogRow = {
  athlete_id: 'u1',
  meal_id: 'm1',
  logged_on: '2026-12-12',
  meal_option_id: 'o1',
}

const target = { userId: 'u1', date: '2026-12-12' }

describe('overlayMealLogs', () => {
  it('adds a pending tick', () => {
    const rows = overlayMealLogs(
      [breakfast],
      [entry(tickChange({ ...target, mealId: 'm2', optionId: null }))],
    )
    expect(rows).toEqual([
      breakfast,
      {
        athlete_id: 'u1',
        meal_id: 'm2',
        logged_on: '2026-12-12',
        meal_option_id: null,
      },
    ])
  })

  it('changes the option of a ticked meal and removes an unticked one', () => {
    expect(
      overlayMealLogs(
        [breakfast],
        [entry(tickChange({ ...target, mealId: 'm1', optionId: 'o2' }))],
      ),
    ).toEqual([{ ...breakfast, meal_option_id: 'o2' }])
    expect(
      overlayMealLogs(
        [breakfast],
        [entry(untickChange({ ...target, mealId: 'm1' }))],
      ),
    ).toEqual([])
  })

  it('ignores entries of other tables', () => {
    const other = entry({
      userId: 'u1',
      table: 'daily_metrics',
      key: { athlete_id: 'u1', recorded_on: '2026-12-12' },
      op: 'upsert',
      patch: { steps: 1 },
      group: 'g',
      context: { kind: 'daily', date: '2026-12-12' },
    })
    expect(overlayMealLogs([breakfast], [other])).toEqual([breakfast])
  })
})

describe('applySentMealLog', () => {
  const data: MealLogsData = { since: '2026-09-13', rows: [breakfast] }

  it('writes the returned row, picked to the cached columns', () => {
    const sent = entry(tickChange({ ...target, mealId: 'm2', optionId: 'o3' }))
    const result = applySentMealLog(data, sent, {
      id: 'server-id',
      athlete_id: 'u1',
      meal_id: 'm2',
      logged_on: '2026-12-12',
      meal_option_id: 'o3',
      created_at: 'x',
      updated_at: 'y',
    })
    expect(result).toEqual({
      since: '2026-09-13',
      rows: [
        breakfast,
        {
          athlete_id: 'u1',
          meal_id: 'm2',
          logged_on: '2026-12-12',
          meal_option_id: 'o3',
        },
      ],
    })
  })

  it('replaces the row with the same natural key', () => {
    const sent = entry(tickChange({ ...target, mealId: 'm1', optionId: 'o2' }))
    const result = applySentMealLog(data, sent, {
      ...breakfast,
      meal_option_id: 'o2',
    })
    expect(result.rows).toEqual([{ ...breakfast, meal_option_id: 'o2' }])
  })

  it('removes the row after a delete', () => {
    const sent = entry(untickChange({ ...target, mealId: 'm1' }))
    expect(applySentMealLog(data, sent, null).rows).toEqual([])
  })

  it('leaves the data alone for another table', () => {
    const sent = entry({
      userId: 'u1',
      table: 'daily_metrics',
      key: { athlete_id: 'u1', recorded_on: '2026-12-12' },
      op: 'upsert',
      patch: { steps: 1 },
      group: 'g',
      context: { kind: 'daily', date: '2026-12-12' },
    })
    expect(applySentMealLog(data, sent, { steps: 1 })).toBe(data)
  })
})
