import type { IntrasquadEventItem, IntrasquadState } from "@swimbuzz/shared"
import { enteredLegTimes, RunSession } from "@swimbuzz/shared/intrasquad"
import { lineupTeamsOf, normalizeResult, type RelayResult } from "@swimbuzz/shared/relay-lineup"
import { api } from "./api"

/** Leg times for these swimmers over the last year, and their fastest relays. */
export async function fetchRelays(
  state: IntrasquadState,
  event: IntrasquadEventItem,
  athleteIds: string[],
  relayCount: number
): Promise<RelayResult> {
  const result = await api.optimalRelays({
    meetId: state.meetId,
    relayEvent: event.event,
    course: state.course,
    gender: event.gender,
    relayCount,
    withinDays: null,
    limitDays: 365,
    athleteIds,
    signupTimes: enteredLegTimes(state, event),
  })
  return normalizeResult(result as RelayResult)
}

export const buildLineup = async (...args: Parameters<typeof fetchRelays>) => lineupTeamsOf(await fetchRelays(...args))

export function openRunSession(initial: IntrasquadState): RunSession {
  return new RunSession(initial, {
    send: (command) => api.runIntrasquad(initial.meetId, command),
    poll: (version) => api.pollIntrasquad(initial.meetId, version),
    buildLineup,
  })
}
