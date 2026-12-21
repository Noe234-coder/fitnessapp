import { supabase } from '@/lib/supabase'

import type { SendResult } from './outbox'
import { OUTBOX_TABLES, upsertPayload, type OutboxEntry } from './outbox-rules'
import { NoRowWrittenError } from './write-errors'

// Sends one outbox entry with supabase-js (spec "Flush"): an upsert on the
// natural key with the key fields plus the entry's fields (no `id` except a
// training session's: upsertPayload), or a delete by natural key. updated_at is never sent: the server trigger sets it.
// Every request gives up after SEND_TIMEOUT_MS: postgrest-js then answers
// status 0, which write-errors.ts classifies as a network error (retried).

/** How long one request may take before it is aborted. */
const SEND_TIMEOUT_MS = 15_000

type Answer = {
  data: Record<string, unknown>[] | null
  error: { code: string; message: string } | null
  status: number
}

/** The part of the query builder used here, for any outbox table. */
type Request = { abortSignal(signal: AbortSignal): PromiseLike<Answer> }
type LooseTable = {
  upsert(
    values: Record<string, unknown>,
    options: { onConflict: string },
  ): { select(columns?: string): Request }
  delete(): {
    match(query: Record<string, unknown>): {
      select(columns: string): Request
    }
  }
  select(columns: string): {
    match(query: Record<string, unknown>): Request
  }
}

const timeout = () => AbortSignal.timeout(SEND_TIMEOUT_MS)

function failure(answer: Answer): SendResult {
  // Only the status and the code: never the row or the message's values.
  return {
    ok: false,
    error: { status: answer.status, code: answer.error?.code ?? '' },
  }
}

export async function sendEntry(entry: OutboxEntry): Promise<SendResult> {
  const table = supabase.from(entry.table) as unknown as LooseTable
  if (entry.op === 'upsert') {
    const answer = await table
      .upsert(upsertPayload(entry), {
        onConflict: OUTBOX_TABLES[entry.table].key.join(','),
      })
      .select()
      .abortSignal(timeout())
    if (answer.error) return failure(answer)
    const row = answer.data?.[0]
    if (answer.data?.length !== 1 || !row) {
      return { ok: false, error: new NoRowWrittenError() }
    }
    return { ok: true, row }
  }

  const answer = await table
    .delete()
    .match(entry.key)
    .select('id')
    .abortSignal(timeout())
  if (answer.error) return failure(answer)
  if ((answer.data?.length ?? 0) > 0) return { ok: true, row: null }
  // Nothing deleted: either the row never reached the server (it was
  // created and removed offline), or RLS kept it (the link ended).
  const check = await table.select('id').match(entry.key).abortSignal(timeout())
  if (check.error) return failure(check)
  return (check.data?.length ?? 0) === 0
    ? { ok: true, row: null }
    : { ok: false, error: new NoRowWrittenError() }
}
