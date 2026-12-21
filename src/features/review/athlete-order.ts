/**
 * The athletes list's order (spec "Athletes list"): the trainer himself
 * first, then athletes with a new or updated check-in, then the rest. The
 * incoming order (by name) is kept within each group.
 */
export function orderForReview<T extends { id: string; isSelf: boolean }>(
  athletes: readonly T[],
  pending: ReadonlySet<string>,
): T[] {
  const rank = (athlete: T) =>
    athlete.isSelf ? 0 : pending.has(athlete.id) ? 1 : 2
  return athletes
    .map((athlete, index) => ({ athlete, index }))
    .sort((a, b) => rank(a.athlete) - rank(b.athlete) || a.index - b.index)
    .map(({ athlete }) => athlete)
}
