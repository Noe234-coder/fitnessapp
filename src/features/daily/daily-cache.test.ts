import { describe, expect, it } from 'vitest'

import { mergeChange, type OutboxEntry } from '@/lib/offline/outbox-rules'

import { applySentDaily, overlayDaily, type DailyRow } from './daily-cache'
import { metricsChange } from './daily-writes'

const day: DailyRow = {
  athlete_id: 'u1',
  recorded_on: '2026-12-12',
  fasted_weight_kg: 80.5,
  steps: null,
  sleep_minutes: null,
  stress: null,
}

function entry(
  fields: Parameters<typeof metricsChange>[0]['fields'],
  date = '2026-12-12',
): OutboxEntry {
  return {
    ...mergeChange(undefined, metricsChange({ userId: 'u1', date, fields }), {
      id: 'e',
      now: 1,
    }),
    seq: 1,
  }
}

describe('overlayDaily', () => {
  it('applies a pending field to the cached day', () => {
    expect(overlayDaily([day], [entry({ steps: 9000 })])).toEqual([
      { ...day, steps: 9000 },
    ])
  })

  it('adds a day that only exists on the phone', () => {
    expect(overlayDaily([], [entry({ stress: 4 }, '2026-12-13')])).toEqual([
      {
        athlete_id: 'u1',
        recorded_on: '2026-12-13',
        fasted_weight_kg: null,
        steps: null,
        sleep_minutes: null,
        stress: 4,
      },
    ])
  })
})

describe('applySentDaily', () => {
  it('writes the returned row, picked to the cached columns', () => {
    const result = applySentDaily([day], entry({ steps: 9000 }), {
      id: 'server',
      ...day,
      steps: 9000,
      updated_at: 'x',
    })
    expect(result).toEqual([{ ...day, steps: 9000 }])
  })

  it('keeps a row whose fields are all null', () => {
    const result = applySentDaily([day], entry({ fasted_weight_kg: null }), {
      ...day,
      fasted_weight_kg: null,
    })
    expect(result).toEqual([{ ...day, fasted_weight_kg: null }])
  })
})
