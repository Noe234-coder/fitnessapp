import { describe, expect, it } from 'vitest'

import {
  DEFAULT_REST_S,
  formatClock,
  readTimer,
  secondsLeft,
  stepDuration,
  writeTimer,
} from './rest-timer'

function memory(initial: string | null = null) {
  let value = initial
  return {
    getItem: () => value,
    setItem: (_key: string, next: string) => {
      value = next
    },
  }
}
const NOW = 1_800_000_000_000

describe('rest timer', () => {
  it('steps stay between 15 s and 10 min', () => {
    expect(stepDuration(120, 15)).toBe(135)
    expect(stepDuration(15, -15)).toBe(15)
    expect(stepDuration(600, 15)).toBe(600)
  })

  it('shows minutes and seconds', () => {
    expect(formatClock(120)).toBe('2:00')
    expect(formatClock(65)).toBe('1:05')
    expect(formatClock(0)).toBe('0:00')
  })

  it('rounds up, so it reaches zero only at the end', () => {
    expect(secondsLeft(NOW + 1, NOW)).toBe(1)
    expect(secondsLeft(NOW, NOW)).toBe(0)
    expect(secondsLeft(NOW - 5000, NOW)).toBe(0)
  })

  it('keeps the duration and a running timer', () => {
    const storage = memory()
    writeTimer(storage, { durationS: 90, endsAt: NOW + 30_000 })
    expect(readTimer(storage, NOW)).toEqual({
      durationS: 90,
      endsAt: NOW + 30_000,
    })
  })

  it('is idle once the end has passed, or is impossibly far', () => {
    const storage = memory()
    writeTimer(storage, { durationS: 90, endsAt: NOW - 1 })
    expect(readTimer(storage, NOW)).toEqual({ durationS: 90, endsAt: null })
    writeTimer(storage, { durationS: 90, endsAt: NOW + 5 * 3_600_000 })
    expect(readTimer(storage, NOW)).toEqual({ durationS: 90, endsAt: null })
  })

  it('falls back on missing, corrupt or blocked storage', () => {
    const idle = { durationS: DEFAULT_REST_S, endsAt: null }
    expect(readTimer(memory(), NOW)).toEqual(idle)
    expect(readTimer(memory('nope'), NOW)).toEqual(idle)
    expect(readTimer(memory('null'), NOW)).toEqual(idle)
    expect(readTimer(memory('{"durationS":"9","endsAt":"x"}'), NOW)).toEqual(
      idle,
    )
    const blocked = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(readTimer(blocked, NOW)).toEqual(idle)
    expect(() => writeTimer(blocked, idle)).not.toThrow()
  })
})
