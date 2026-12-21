import { describe, expect, it, vi } from 'vitest'

import { createMemoryOutboxStorage } from './memory-storage'
import { createOutbox, type SendResult } from './outbox'
import type { OutboxChange, OutboxEntry } from './outbox-rules'
import { NoRowWrittenError } from './write-errors'

const CONTEXT = {
  kind: 'session',
  trainingDayId: 'day-1',
  programWeek: 1,
} as const

function sessionChange(userId = 'a1', session = 'session-1'): OutboxChange {
  return {
    userId,
    table: 'training_sessions',
    key: { training_day_id: 'day-1', program_week: 1 },
    op: 'upsert',
    patch: { id: session, athlete_id: userId, performed_on: '2026-12-15' },
    group: session,
    context: CONTEXT,
  }
}

function setChange(
  setNumber: number,
  patch: Record<string, unknown>,
  op: 'upsert' | 'delete' = 'upsert',
  userId = 'a1',
): OutboxChange {
  return {
    userId,
    table: 'set_logs',
    key: {
      training_session_id: 'session-1',
      day_exercise_id: 'de-1',
      set_number: setNumber,
    },
    op,
    patch,
    group: 'session-1',
    context: CONTEXT,
  }
}

type Harness = ReturnType<typeof harness>

function harness() {
  const storage = createMemoryOutboxStorage()
  let online = true
  let user: string | null = 'a1'
  let ids = 0
  const results: SendResult[] = []
  const sent: OutboxEntry[] = []
  const send = vi.fn(async (entry: OutboxEntry): Promise<SendResult> => {
    sent.push(structuredClone(entry))
    return results.shift() ?? { ok: true, row: { id: 'row' } }
  })
  const outbox = createOutbox({
    storage,
    send,
    isOnline: () => online,
    currentUserId: () => user,
    now: () => 1000,
    newId: () => `id-${++ids}`,
  })
  return {
    storage,
    outbox,
    send,
    sent,
    /** Queues the next send results, in order. */
    answer(...next: SendResult[]) {
      results.push(...next)
    },
    setOnline(value: boolean) {
      online = value
    },
    setUser(value: string | null) {
      user = value
    },
  }
}

/** Enqueues without the automatic flush finishing first. */
async function enqueueOffline(h: Harness, ...changes: OutboxChange[]) {
  h.setOnline(false)
  for (const change of changes) await h.outbox.enqueue(change)
  h.setOnline(true)
}

const networkError: SendResult = {
  ok: false,
  error: new TypeError('Failed to fetch'),
}
const rlsError: SendResult = {
  ok: false,
  error: { status: 403, code: '42501' },
}

describe('enqueue', () => {
  it('stores one entry per row, merging changes', async () => {
    const h = harness()
    await enqueueOffline(
      h,
      sessionChange(),
      setChange(1, { reps: 8 }),
      setChange(1, { weight_kg: 60 }),
    )
    const entries = h.outbox.getSnapshot()
    expect(entries).toHaveLength(2)
    expect(entries[1]?.patch).toEqual({ reps: 8, weight_kg: 60 })
    expect(h.send).not.toHaveBeenCalled()
  })

  it('flushes right after a write when online', async () => {
    const h = harness()
    await h.outbox.enqueue(sessionChange())
    await h.outbox.flush()
    expect(h.send).toHaveBeenCalledOnce()
    expect(h.outbox.getSnapshot()).toEqual([])
  })
})

describe('flush', () => {
  it('sends in order, removes each sent entry and reports the row', async () => {
    const h = harness()
    const onSent = vi.fn()
    h.outbox.onSent(onSent)
    await enqueueOffline(h, sessionChange(), setChange(1, { reps: 8 }))
    h.answer(
      { ok: true, row: { id: 'session-1' } },
      { ok: true, row: { id: 'set' } },
    )
    await h.outbox.flush()
    expect(h.sent.map((entry) => entry.table)).toEqual([
      'training_sessions',
      'set_logs',
    ])
    expect(onSent).toHaveBeenCalledTimes(2)
    expect(onSent.mock.calls[1]?.[1]).toEqual({ id: 'set' })
    expect(await h.storage.list('a1')).toEqual([])
  })

  it('reports whether anything was sent', async () => {
    const h = harness()
    const onFlushed = vi.fn()
    h.outbox.onFlushed(onFlushed)
    await enqueueOffline(h, sessionChange())
    await h.outbox.flush()
    expect(onFlushed).toHaveBeenLastCalledWith(true)
    await h.outbox.flush()
    expect(onFlushed).toHaveBeenLastCalledWith(false)
  })

  it('keeps an entry that changed while it was being sent', async () => {
    const h = harness()
    await enqueueOffline(h, setChange(1, { reps: 8 }))
    let release: (result: SendResult) => void = () => undefined
    h.send.mockImplementationOnce(
      (entry) =>
        new Promise((resolve) => {
          h.sent.push(structuredClone(entry))
          release = resolve
        }),
    )
    const flushing = h.outbox.flush()
    await vi.waitFor(() => expect(h.send).toHaveBeenCalledOnce())
    h.setOnline(false)
    await h.outbox.enqueue(setChange(1, { weight_kg: 60 }))
    h.setOnline(true)
    release({ ok: true, row: null })
    await flushing
    // The first send did not remove the merged entry: the flush that the
    // second write asked for sent it again, with both fields.
    expect(h.send).toHaveBeenCalledTimes(2)
    expect(h.sent[0]?.patch).toEqual({ reps: 8 })
    expect(h.sent[1]?.patch).toEqual({ reps: 8, weight_kg: 60 })
    expect(await h.storage.list('a1')).toEqual([])
  })

  it('leaves a newer revision pending when the sent one is refused', async () => {
    const h = harness()
    await enqueueOffline(h, setChange(1, { reps: 8 }))
    let release: (result: SendResult) => void = () => undefined
    h.send.mockImplementationOnce(
      (entry) =>
        new Promise((resolve) => {
          h.sent.push(structuredClone(entry))
          release = resolve
        }),
    )
    const flushing = h.outbox.flush()
    await vi.waitFor(() => expect(h.send).toHaveBeenCalledOnce())
    h.setOnline(false)
    await h.outbox.enqueue(setChange(1, { reps: 9 }))
    h.setOnline(true)
    release({ ok: false, error: { status: 400, code: '23514' } })
    await flushing
    // The refusal was for reps 8; reps 9 was sent again and accepted.
    expect(h.send).toHaveBeenCalledTimes(2)
    expect(h.sent[1]?.patch).toEqual({ reps: 9 })
    expect(await h.storage.list('a1')).toEqual([])
  })

  it('stops at a retryable error and keeps the entries', async () => {
    const h = harness()
    await enqueueOffline(h, sessionChange(), setChange(1, { reps: 8 }))
    h.answer(networkError)
    await h.outbox.flush()
    expect(h.send).toHaveBeenCalledOnce()
    const entries = await h.storage.list('a1')
    expect(entries).toHaveLength(2)
    expect(entries[0]).toMatchObject({
      status: 'pending',
      attempts: 1,
      lastError: 'network',
    })
  })

  it('retries a 401 at the next trigger', async () => {
    const h = harness()
    await enqueueOffline(h, sessionChange())
    h.answer({ ok: false, error: { status: 401, code: 'PGRST301' } })
    await h.outbox.flush()
    expect(h.outbox.getSnapshot()[0]?.status).toBe('pending')
    await h.outbox.flush()
    expect(h.outbox.getSnapshot()).toEqual([])
  })

  it('marks a refused session failed and holds its sets', async () => {
    const h = harness()
    await enqueueOffline(h, sessionChange(), setChange(1, { reps: 8 }))
    h.answer(rlsError)
    await h.outbox.flush()
    expect(h.send).toHaveBeenCalledOnce()
    const entries = await h.storage.list('a1')
    expect(entries.map((entry) => entry.status)).toEqual(['failed', 'pending'])
    expect(entries[0]?.lastError).toBe('rls')
    // Never retried automatically.
    await h.outbox.flush()
    expect(h.send).toHaveBeenCalledOnce()
  })

  it('marks a write that touched no row failed, and goes on', async () => {
    const h = harness()
    await enqueueOffline(
      h,
      setChange(1, { reps: 8 }),
      setChange(2, { reps: 8 }),
    )
    h.answer({ ok: false, error: new NoRowWrittenError() })
    await h.outbox.flush()
    expect(h.send).toHaveBeenCalledTimes(2)
    const entries = await h.storage.list('a1')
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ status: 'failed', lastError: 'no_row' })
  })

  it('sends nothing offline or without a signed-in user', async () => {
    const h = harness()
    await enqueueOffline(h, sessionChange())
    h.setOnline(false)
    await h.outbox.flush()
    h.setOnline(true)
    h.setUser(null)
    await h.outbox.flush()
    expect(h.send).not.toHaveBeenCalled()
  })

  it("never sends or shows another user's entries", async () => {
    const h = harness()
    h.setUser('a2')
    await enqueueOffline(h, sessionChange('a2'))
    h.setUser('a1')
    await h.outbox.reload()
    expect(h.outbox.getSnapshot()).toEqual([])
    await h.outbox.flush()
    expect(h.send).not.toHaveBeenCalled()
    expect(await h.storage.list('a2')).toHaveLength(1)
  })

  it('runs one flush at a time', async () => {
    const h = harness()
    await enqueueOffline(h, sessionChange())
    await Promise.all([h.outbox.flush(), h.outbox.flush(), h.outbox.flush()])
    expect(h.send).toHaveBeenCalledOnce()
  })
})

describe('flush lock', () => {
  it('runs each flush inside withLock, when given', async () => {
    const storage = createMemoryOutboxStorage()
    const calls: string[] = []
    const outbox = createOutbox({
      storage,
      send: async () => {
        calls.push('send')
        return { ok: true, row: null }
      },
      isOnline: () => true,
      currentUserId: () => 'a1',
      now: () => 1000,
      newId: () => 'id',
      withLock: async (run) => {
        calls.push('lock')
        const result = await run()
        calls.push('unlock')
        return result
      },
    })
    await outbox.enqueue(sessionChange())
    await outbox.flush()
    expect(calls).toEqual(['lock', 'send', 'unlock'])
    await outbox.flush()
    expect(calls).toEqual(['lock', 'send', 'unlock', 'lock', 'unlock'])
  })
})

describe('error groups', () => {
  it('retries a group: clears the failed state and sends it', async () => {
    const h = harness()
    await enqueueOffline(h, sessionChange(), setChange(1, { reps: 8 }))
    h.answer(rlsError)
    await h.outbox.flush()
    await h.outbox.retryGroup('group:session-1')
    expect(h.send).toHaveBeenCalledTimes(3)
    expect(await h.storage.list('a1')).toEqual([])
  })

  it('discards a group', async () => {
    const h = harness()
    await enqueueOffline(
      h,
      sessionChange(),
      setChange(1, { reps: 8 }),
      setChange(1, { reps: 8 }, 'upsert', 'a1'),
    )
    h.answer(rlsError)
    await h.outbox.flush()
    await h.outbox.discardGroup('group:session-1')
    expect(await h.storage.list('a1')).toEqual([])
    expect(h.outbox.getSnapshot()).toEqual([])
  })
})

describe('clearUser and countFor', () => {
  it("removes only that user's entries", async () => {
    const h = harness()
    await enqueueOffline(h, sessionChange('a1'), setChange(1, { reps: 8 }))
    h.setUser('a2')
    await enqueueOffline(h, sessionChange('a2'))
    expect(await h.outbox.countFor('a1')).toBe(2)
    await h.outbox.clearUser('a1')
    expect(await h.outbox.countFor('a1')).toBe(0)
    expect(await h.outbox.countFor('a2')).toBe(1)
  })
})
