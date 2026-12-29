import { INTRASQUAD_RELAY_MIN, type IntrasquadCommand, type IntrasquadEventItem, type IntrasquadState } from "../intrasquad"
import { relaySetsWith } from "./relay-sets"
import { eventHappens, isScratched } from "./view"

export type RelaySets = Extract<IntrasquadCommand, { type: "saveRelays" }>["sets"]

/** The most relays a team can enter in one event: A to D. */
export const MAX_RELAYS = 4

/** A relay as it's put together: who swims each leg, and their time (theirs on record, or a coach's). */
export type RelayLineup = { legs: { athleteId: string; timeMs?: number | null; custom?: boolean }[] }

/** Finds the fastest relays from these swimmers. */
export type BuildLineup = (
  state: IntrasquadState,
  event: IntrasquadEventItem,
  athleteIds: string[],
  relayCount: number
) => Promise<RelayLineup[]>

/** A team's swimmers who can swim the relay, and those who signed up for it. */
export function relayPool(state: IntrasquadState, event: IntrasquadEventItem, team: 1 | 2) {
  const pool = state.swimmers.filter(
    (s) => s.team === team && !isScratched(s, event.id) && (event.gender === "X" || s.gender === event.gender)
  )
  return { pool, signedUp: pool.filter((s) => s.entries.some((e) => e.eventId === event.id)) }
}

/**
 * Whether a team's relays in an event are set: once the program is final. Until the event's results are posted,
 * a scratch opens them again, for someone to swim in their place.
 */
export function relaysLocked(state: IntrasquadState, event: IntrasquadEventItem, team: 1 | 2): boolean {
  if (!state.heatSheetFinal) return false
  if (event.posted) return true
  const swimming = new Set(relayPool(state, event, team).pool.map((s) => s.athleteId))
  return !state.relays.some((r) => r.eventId === event.id && r.team === team && r.legs.some((id) => !swimming.has(id)))
}

/** The lineup as it's saved. A relay with someone who has no time is saved without one, as NT. */
export function toRelaySet(lineup: RelayLineup[]): RelaySets[number]["relays"] {
  return lineup.map(({ legs }) => ({
    legs: legs.map((leg) => leg.athleteId),
    seedMs: legs.some((leg) => leg.timeMs == null) ? 0 : legs.reduce((sum, leg) => sum + leg.timeMs!, 0),
    customMs: legs.map((leg) => (leg.custom ? (leg.timeMs ?? 0) : 0)),
  }))
}

/** As many relays as this many sign-ups fill. */
export const relaysFor = (signedUp: number) => Math.min(MAX_RELAYS, Math.floor(signedUp / 4))

/**
 * The relays that go when a swimmer leaves some events: the sets they're on, to be built again from who's left,
 * and any with more relays than the sign-ups left fill.
 */
export function relaySetsLost(state: IntrasquadState, athleteId: string, eventIds: readonly string[]) {
  const team = state.swimmers.find((s) => s.athleteId === athleteId)?.team
  if (!team) return []
  const theirs = relaySetsWith(state.relays, new Set([athleteId]))
  return state.events
    .filter((e) => e.isRelay && eventIds.includes(e.id))
    .filter((event) => {
      const built = state.relays.filter((r) => r.eventId === event.id && r.team === team).length
      const left = relayPool(state, event, team).signedUp.filter((s) => s.athleteId !== athleteId).length
      return theirs.some((r) => r.eventId === event.id) || built > relaysFor(left)
    })
    .map((event) => ({ eventId: event.id, team }))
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
export async function buildMissingRelays(
  state: IntrasquadState,
  build: BuildLineup
): Promise<{ sets: RelaySets; error: string | null }> {
  const missing = unbuiltRelays(state)
  const built = await Promise.allSettled(missing.map(({ event, signedUp }) => build(state, event, signedUp, relaysFor(signedUp.length))))
  const sets: RelaySets = []
  let error: string | null = null
  built.forEach((result, i) => {
    const { event, team } = missing[i]
    if (result.status === "fulfilled") sets.push({ eventId: event.id, team, relays: toRelaySet(result.value) })
    else error = result.reason instanceof Error ? result.reason.message : "Couldn't build relays"
  })
  return { sets, error }
}
