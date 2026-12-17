/** One of the trainer's active athletes, as the screens show him. */
export type AthleteSummary = {
  id: string
  /** Null when the profile has no name (or could not be read). */
  fullName: string | null
  /** The trainer himself, self-linked as his own athlete (D1). */
  isSelf: boolean
}

/**
 * The trainer's active athletes from his link rows' athlete ids and their
 * profiles: himself first, then by name in Spanish order, nameless ones last.
 */
export function toAthleteList(
  trainerId: string,
  athleteIds: readonly string[],
  profiles: readonly { id: string; full_name: string | null }[],
): AthleteSummary[] {
  const names = new Map(
    profiles.map((row) => [row.id, row.full_name?.trim() || null]),
  )
  return [...new Set(athleteIds)]
    .map((id) => ({
      id,
      fullName: names.get(id) ?? null,
      isSelf: id === trainerId,
    }))
    .sort((a, b) => {
      if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1
      if (a.fullName === null || b.fullName === null) {
        return a.fullName === b.fullName ? 0 : a.fullName === null ? 1 : -1
      }
      return a.fullName.localeCompare(b.fullName, 'es')
    })
}
