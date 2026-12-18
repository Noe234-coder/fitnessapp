/** The row a trainer already has for a swap's (from, to) pair, if any. */
export type ExistingSwap = { id: string; archived_at: string | null }

export type SwapSavePlan =
  | { kind: 'insert' }
  | { kind: 'update'; id: string }
  /** The pair already has an active swap (other than the one edited). */
  | { kind: 'exists' }
  /**
   * The pair has an archived swap: it is restored with the new values, and
   * the edited swap, if any, is archived (it moved to that pair).
   */
  | { kind: 'restore'; archiveId: string | null }

/**
 * How to save a swap: `editingId` is the swap being edited (null for a new
 * one), `existing` the row already holding the target pair.
 */
export function planSwapSave(
  editingId: string | null,
  existing: ExistingSwap | null,
): SwapSavePlan {
  if (existing === null || existing.id === editingId) {
    return editingId === null
      ? { kind: 'insert' }
      : { kind: 'update', id: editingId }
  }
  if (existing.archived_at === null) return { kind: 'exists' }
  return { kind: 'restore', archiveId: editingId }
}
