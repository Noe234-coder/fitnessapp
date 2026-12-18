import { describe, expect, it, vi } from 'vitest'

import type { OutboxEntry } from '@/lib/offline/outbox-rules'

import { createRetryTimer, retryDelayMs, retryWaiting } from './retry-timer'

describe('retryDelayMs', () => {
  it('doubles from 30 s and stops at 5 min', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(retryDelayMs)).toEqual([
      30_000, 60_000, 120_000, 240_000, 300_000, 300_000, 300_000,
    ])
  })
})

function harness() {
  const run = vi.fn()
  const timers = new Map<number, { fn: () => void; ms: number }>()
  let next = 0
  const timer = createRetryTimer({
    run,
    setTimer: (fn, ms) => {
      timers.set(++next, { fn, ms })
      return next
    },
    clearTimer: (id) => timers.delete(id),
  })
  /** Fires the one armed timer; returns its delay. */
  function fire(): number {
    const [[id, armed]] = [...timers.entries()] as [
      [number, { fn: () => void; ms: number }],
    ]
    timers.delete(id)
    armed.fn()
    return armed.ms
  }
  return { run, timers, timer, fire }
}

describe('createRetryTimer', () => {
  it('arms one timer while retryable entries wait, backing off', () => {
    const h = harness()
    h.timer.update(true)
    h.timer.update(true)
    expect(h.timers.size).toBe(1)
    expect(h.fire()).toBe(30_000)
    expect(h.run).toHaveBeenCalledOnce()
    h.timer.update(true)
    expect(h.fire()).toBe(60_000)
    h.timer.update(true)
    expect(h.fire()).toBe(120_000)
  })

  it('clears the timer and the backoff when nothing waits', () => {
    const h = harness()
    h.timer.update(true)
    h.fire()
    h.timer.update(true)
    h.timer.update(false)
    expect(h.timers.size).toBe(0)
    h.timer.update(true)
    expect(h.fire()).toBe(30_000)
  })

  it('stops on cancel (sign-out, offline)', () => {
    const h = harness()
    h.timer.update(true)
    h.timer.cancel()
    expect(h.timers.size).toBe(0)
    expect(h.run).not.toHaveBeenCalled()
  })
})

describe('retryWaiting', () => {
  const entry = (status: string, lastError: string | null) =>
    ({ status, lastError }) as unknown as OutboxEntry

  it('is true when a pending entry failed with a retryable error', () => {
    expect(retryWaiting([entry('pending', 'network')])).toBe(true)
    expect(retryWaiting([entry('pending', 'server')])).toBe(true)
  })

  it('is false for new, held or failed entries', () => {
    expect(retryWaiting([])).toBe(false)
    expect(retryWaiting([entry('pending', null)])).toBe(false)
    expect(retryWaiting([entry('failed', 'rls')])).toBe(false)
  })
})
