/**
 * A team's relays in one event are built together, so when one loses a swimmer the whole set goes:
 * which sets any of these swimmers are on.
 */
export function relaySetsWith(
  relays: readonly { eventId: string; team: number; legs: string[] }[],
  athleteIds: ReadonlySet<string>
): { eventId: string; team: number }[] {
  return relays.filter((r) => r.legs.some((id) => athleteIds.has(id))).map(({ eventId, team }) => ({ eventId, team }))
}
