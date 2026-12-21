import { describe, expect, it } from 'vitest'

import {
  autoDayType,
  currentOverride,
  memoryKey,
  effectiveDayType,
  overrideKey,
  readOverride,
  writeOverride,
  type OverrideStorage,
} from './day-type'

function memoryStorage(): OverrideStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

describe('autoDayType', () => {
  const sessions = [
    { performed_on: '2026-12-10' },
    { performed_on: '2026-12-12' },
  ]

  it('is training when a session was performed on that date', () => {
    expect(autoDayType(sessions, '2026-12-12')).toBe('training')
  })

  it('is rest otherwise', () => {
    expect(autoDayType(sessions, '2026-12-11')).toBe('rest')
    expect(autoDayType([], '2026-12-12')).toBe('rest')
  })
})

describe('effectiveDayType', () => {
  it('takes the override when there is one', () => {
    expect(effectiveDayType('rest', 'training')).toBe('training')
    expect(effectiveDayType('training', null)).toBe('training')
  })
})

describe('day type overrides', () => {
  const today = '2026-12-21'

  it('are kept per user and date', () => {
    const storage = memoryStorage()
    writeOverride(storage, 'u1', '2026-12-20', 'training', today)
    expect(readOverride(storage, 'u1', '2026-12-20')).toBe('training')
    expect(readOverride(storage, 'u1', '2026-12-19')).toBeNull()
    expect(readOverride(storage, 'u2', '2026-12-20')).toBeNull()
    expect(storage.data.has(overrideKey('u1'))).toBe(true)
  })

  it('are removed with null, and the key goes with the last one', () => {
    const storage = memoryStorage()
    writeOverride(storage, 'u1', '2026-12-20', 'rest', today)
    writeOverride(storage, 'u1', '2026-12-20', null, today)
    expect(readOverride(storage, 'u1', '2026-12-20')).toBeNull()
    expect(storage.data.size).toBe(0)
  })

  it('older than 60 days are dropped on the next write', () => {
    const storage = memoryStorage()
    storage.setItem(
      overrideKey('u1'),
      JSON.stringify({ '2026-10-21': 'rest', '2026-10-22': 'training' }),
    )
    writeOverride(storage, 'u1', '2026-12-21', 'training', today)
    expect(readOverride(storage, 'u1', '2026-10-21')).toBeNull()
    expect(readOverride(storage, 'u1', '2026-10-22')).toBe('training')
  })

  it('ignore unreadable or invalid stored values', () => {
    const storage = memoryStorage()
    storage.setItem(overrideKey('u1'), '{not json')
    expect(readOverride(storage, 'u1', '2026-12-20')).toBeNull()
    storage.setItem(overrideKey('u1'), JSON.stringify({ '2026-12-20': 'x' }))
    expect(readOverride(storage, 'u1', '2026-12-20')).toBeNull()
  })

  it('never throw when the storage does', () => {
    const broken: OverrideStorage = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
      removeItem: () => {
        throw new Error('denied')
      },
    }
    expect(readOverride(broken, 'u1', '2026-12-20')).toBeNull()
    expect(() =>
      writeOverride(broken, 'u1', '2026-12-20', 'rest', today),
    ).not.toThrow()
  })
})

describe('currentOverride (memory first, then the device)', () => {
  it('uses the in-memory switch when storage is unavailable', () => {
    const memory = new Map([
      [memoryKey('u1', '2026-12-20'), 'training' as const],
    ])
    expect(currentOverride(memory, null, 'u1', '2026-12-20')).toBe('training')
  })

  it('prefers memory over storage, null in memory meaning auto', () => {
    const storage = memoryStorage()
    writeOverride(storage, 'u1', '2026-12-20', 'rest', '2026-12-21')
    const memory = new Map<string, 'training' | 'rest' | null>()
    expect(currentOverride(memory, storage, 'u1', '2026-12-20')).toBe('rest')
    memory.set(memoryKey('u1', '2026-12-20'), null)
    expect(currentOverride(memory, storage, 'u1', '2026-12-20')).toBeNull()
  })

  it('works when the storage throws', () => {
    const broken: OverrideStorage = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
      removeItem: () => {
        throw new Error('denied')
      },
    }
    const memory = new Map<string, 'training' | 'rest' | null>()
    expect(currentOverride(memory, broken, 'u1', '2026-12-20')).toBeNull()
    memory.set(memoryKey('u1', '2026-12-20'), 'rest')
    expect(currentOverride(memory, broken, 'u1', '2026-12-20')).toBe('rest')
  })
})
