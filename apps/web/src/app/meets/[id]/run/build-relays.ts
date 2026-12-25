import { eventHappens } from "@/lib/intrasquad/view"
import {
  defaultBuildSettings,
  fetchOptimalRelay,
  lineupTeamsOf,
  RELAY_LETTERS,
  type LineupTeam,
} from "@/lib/meet/relay-builder"
import { INTRASQUAD_RELAY_MIN, type IntrasquadCommand, type IntrasquadEventItem, type IntrasquadState } from "@swimbuzz/shared"

export type RelaySets = Extract<IntrasquadCommand, { type: "saveRelays" }>["sets"]

/** A team's swimmers who can swim the relay, and those who signed up for it. */
export function relayPool(state: IntrasquadState, event: IntrasquadEventItem, team: 1 | 2) {
  const pool = state.swimmers.filter((s) => s.team === team && !s.scratched && (event.gender === "X" || s.gender === event.gender))
  return { pool, signedUp: pool.filter((s) => s.entries.some((e) => e.eventId === event.id && !e.scratched)) }
}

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

/** The lineup as it's saved. A relay with someone who has no time is saved without one, as NT. */
export function toRelaySet(lineup: LineupTeam[]): RelaySets[number]["relays"] {
  return lineup.map(({ legs }) => ({
    legs: legs.map((leg) => leg.athleteId),
    seedMs: legs.some((leg) => leg.timeMs == null) ? 0 : legs.reduce((sum, leg) => sum + leg.timeMs!, 0),
    customMs: legs.map((leg) => (leg.custom ? (leg.timeMs ?? 0) : 0)),
  }))
}

/** Relays a team has the sign-ups for and hasn't built. */
export function unbuiltRelays(state: IntrasquadState) {
  return state.events
    .filter((e) => e.isRelay && eventHappens(state, e))
    .flatMap((event) =>
      ([1, 2] as const)
        .map((team) => ({ event, team, signedUp: relayPool(state, event, team).signedUp.map((s) => s.athleteId) }))
        .filter(
          ({ team, signedUp }) =>
            signedUp.length >= INTRASQUAD_RELAY_MIN && !state.relays.some((r) => r.eventId === event.id && r.team === team)
        )
    )
}

/** Every relay still to be built, at its fastest, ready to save. */
export async function buildMissingRelays(state: IntrasquadState): Promise<{ sets: RelaySets; error: string | null }> {
  const missing = unbuiltRelays(state)
  const built = await Promise.allSettled(
    missing.map(({ event, signedUp }) => buildLineup(state, event, signedUp, Math.min(RELAY_LETTERS.length, Math.floor(signedUp.length / 4))))
  )
  const sets: RelaySets = []
  let error: string | null = null
  built.forEach((result, i) => {
    const { event, team } = missing[i]
    if (result.status === "fulfilled") sets.push({ eventId: event.id, team, relays: toRelaySet(result.value) })
    else error = result.reason instanceof Error ? result.reason.message : "Couldn't build relays"
  })
  return { sets, error }
}
