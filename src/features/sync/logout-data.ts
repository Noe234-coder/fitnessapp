import type { Drafts } from '@/lib/offline/drafts'
import type { Outbox } from '@/lib/offline/outbox'

// What the logout button warns about and deletes: the user's unsent outbox
// entries and his device drafts. Any other sign-out keeps both (sync.ts).

type UnsentStores = {
  outbox: Pick<Outbox, 'countFor' | 'clearUser'>
  drafts: Pick<Drafts, 'countDraftsFor' | 'clearDraftsFor'>
}

/** A count, or null when the store can't be read. */
async function countOrNull(
  count: () => Promise<number>,
): Promise<number | null> {
  try {
    return await count()
  } catch {
    return null
  }
}

/**
 * This user's unsent entries plus his drafts, or null when a store can't be
 * read: then nobody knows what logout would delete, so the button still
 * asks first (it never reports "nothing to lose" on a failed read).
 */
export async function countUnsent(
  userId: string,
  stores: UnsentStores,
): Promise<number | null> {
  const [entries, drafts] = await Promise.all([
    countOrNull(() => stores.outbox.countFor(userId)),
    countOrNull(() => stores.drafts.countDraftsFor(userId)),
  ])
  if (entries === null || drafts === null) return null
  return entries + drafts
}

/** Deletes this user's unsent entries and drafts (storage errors ignored). */
export async function clearUnsent(
  userId: string,
  stores: UnsentStores,
): Promise<void> {
  await Promise.all([
    stores.outbox.clearUser(userId).catch(() => undefined),
    stores.drafts.clearDraftsFor(userId).catch(() => undefined),
  ])
}
