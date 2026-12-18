import type { Drafts } from '@/lib/offline/drafts'
import type { Outbox } from '@/lib/offline/outbox'

// What the logout button warns about and deletes: the user's unsent outbox
// entries and his device drafts. Any other sign-out keeps both (sync.ts).

type UnsentStores = {
  outbox: Pick<Outbox, 'countFor' | 'clearUser'>
  drafts: Pick<Drafts, 'countDraftsFor' | 'clearDraftsFor'>
}

/** A store that can't be read counts 0: there is nothing to warn about. */
async function countOrZero(count: () => Promise<number>): Promise<number> {
  try {
    return await count()
  } catch {
    return 0
  }
}

/** This user's unsent entries plus his drafts. */
export async function countUnsent(
  userId: string,
  stores: UnsentStores,
): Promise<number> {
  const [entries, drafts] = await Promise.all([
    countOrZero(() => stores.outbox.countFor(userId)),
    countOrZero(() => stores.drafts.countDraftsFor(userId)),
  ])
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
