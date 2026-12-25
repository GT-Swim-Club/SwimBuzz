import { defaultBuildSettings, fetchOptimalRelay, lineupTeamsOf, type LineupTeam } from "@/lib/meet/relay-builder"
import type { IntrasquadEventItem, IntrasquadState } from "@swimbuzz/shared"

export function fetchRelays(state: IntrasquadState, event: IntrasquadEventItem, athleteIds: string[], relayCount: number) {
  return fetchOptimalRelay({
    meetId: state.meetId,
    event: event.event,
    course: state.course,
    gender: event.gender,
    relayCount,
    limitDays: defaultBuildSettings(true).limitDays,
    athleteIds,
  }).then((response) => {
    if (!response.ok) throw new Error(response.error)
    return response.result
  })
}

/** The fastest relays from these swimmers. */
export async function buildLineup(
  state: IntrasquadState,
  event: IntrasquadEventItem,
  athleteIds: string[],
  relayCount: number
): Promise<LineupTeam[]> {
  return lineupTeamsOf(await fetchRelays(state, event, athleteIds, relayCount))
}
