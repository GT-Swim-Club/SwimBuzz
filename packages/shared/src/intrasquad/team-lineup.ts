import type { IntrasquadEventItem, IntrasquadState } from "../intrasquad"
import {
  applyLineupTeams,
  legStroke,
  lineupKey,
  lineupTeamsOf,
  slotTime,
  withPoolAthletes,
  type LineupTeam,
  type RelayResult,
} from "../relay-lineup"
import { relayLegTimes } from "./entry-times"
import { relayLegEvents } from "./relay-projection"
import { relayPool, type RelayLineup } from "./relays"

/** One team's relays in one event while staff put them together, on the web and in the phone app. */

export function savedRelays(state: IntrasquadState, event: IntrasquadEventItem, team: 1 | 2) {
  return state.relays.filter((r) => r.eventId === event.id && r.team === team).sort((a, b) => a.letter.localeCompare(b.letter))
}

/** Changes whenever the team's saved relays do. */
export function savedRelaysKey(state: IntrasquadState, event: IntrasquadEventItem, team: 1 | 2): string {
  return savedRelays(state, event, team).map((r) => `${r.legs}/${r.customMs}/${r.seedMs}`).join("|")
}

export function savedLineup(state: IntrasquadState, event: IntrasquadEventItem, team: 1 | 2): LineupTeam[] {
  const names = new Map(state.roster.map((a) => [a.athleteId, a.name]))
  return savedRelays(state, event, team).map((relay) => ({
    letter: relay.letter,
    legs: relay.legs.map((athleteId, i) => ({
      athleteId,
      name: names.get(athleteId) ?? "Unknown",
      custom: Boolean(relay.customMs[i]),
      timeMs: relay.customMs[i] || null,
    })),
  }))
}

/** A lineup with everyone's times on record, and the rest of the team as alternates. */
export function timedLineup(
  state: IntrasquadState,
  event: IntrasquadEventItem,
  team: 1 | 2,
  times: RelayResult,
  lineup: LineupTeam[]
): RelayResult {
  const { pool } = relayPool(state, event, team)
  const poolIds = new Set(pool.map((s) => s.athleteId))
  const base: RelayResult = {
    relay: times.relay,
    course: times.course,
    teams: [],
    strokeTimes: Object.fromEntries(Object.entries(times.strokeTimes ?? {}).filter(([id]) => poolIds.has(id))),
  }
  return applyLineupTeams(
    withPoolAthletes(base, pool.map((s) => ({ athleteId: s.athleteId, name: s.name, gender: s.gender }))),
    lineup,
    new Map(state.roster.map((a) => [a.athleteId, a.gender]))
  )
}

/** Leg times that came with the meet, so saved relays show at once while the dated ones load. */
export function roughRelayTimes(state: IntrasquadState, event: IntrasquadEventItem): RelayResult {
  const legEvents = relayLegEvents(event.event)
  const legTimes = relayLegTimes(state, event)
  return {
    relay: event.event,
    course: state.course,
    teams: [],
    strokeTimes: Object.fromEntries(
      state.swimmers.map((s) => [
        s.athleteId,
        {
          name: s.name,
          gender: s.gender,
          times: Object.fromEntries(
            legEvents.flatMap((name) => {
              const timeMs = legTimes[s.athleteId]?.[name]
              return timeMs != null ? [[name.split(" ")[1].toLowerCase(), { timeMs, event: name }]] : []
            })
          ),
        },
      ])
    ),
  }
}

/** Whether a lineup differs from what's saved, or a swimmer's time on record has changed since. */
export function lineupChanged(state: IntrasquadState, event: IntrasquadEventItem, team: 1 | 2, result: RelayResult): boolean {
  if (lineupKey(lineupTeamsOf(result)) !== lineupKey(savedLineup(state, event, team))) return true
  const saved = savedRelays(state, event, team)
  return !state.heatSheetFinal && result.teams.some((t, i) => (t.totalMs ?? 0) !== saved[i]?.seedMs)
}

/**
 * Whether these relays are already the fastest ones: the same swimmers on every leg, or a tie. A coach's own
 * time never counts as a tie, since the fastest relays are found without it.
 */
export function relaysOptimal(result: RelayResult, best: RelayLineup[]): boolean {
  return (
    result.teams.length === best.length &&
    result.teams.every(({ legs, totalMs }, i) => {
      const fastest = best[i].legs
      if (legs.every((leg, j) => leg.athleteId === fastest[j]?.athleteId)) return true
      if (totalMs == null || legs.some((leg) => leg.custom) || fastest.some((leg) => leg.timeMs == null)) return false
      return totalMs <= fastest.reduce((sum, leg) => sum + leg.timeMs!, 0)
    })
  )
}

/** Why a lineup can't be saved, or null. */
export function lineupProblem(state: IntrasquadState, event: IntrasquadEventItem, team: 1 | 2, result: RelayResult): string | null {
  const poolIds = new Set(relayPool(state, event, team).pool.map((s) => s.athleteId))
  const legs = result.teams.flatMap((t) => t.legs)
  const gone = legs.find((leg) => !poolIds.has(leg.athleteId))
  if (gone) return `Replace ${gone.name}`
  const untimed = legs.find((leg) => leg.timeMs == null)
  return untimed && state.heatSheetFinal ? `Enter a time for ${untimed.name}` : null
}

/** Who could take a leg, sign-ups first and then by time, with where they are now. */
export function legCandidates(
  state: IntrasquadState,
  event: IntrasquadEventItem,
  team: 1 | 2,
  result: RelayResult,
  letter: string,
  index: number
) {
  const { pool, signedUp } = relayPool(state, event, team)
  const signedUpIds = new Set(signedUp.map((s) => s.athleteId))
  const outgoing = result.teams.find((t) => t.letter === letter)?.legs[index]
  const places = new Map(
    result.teams.flatMap((t) =>
      t.legs.map((leg, i) => [leg.athleteId, result.teams.length > 1 ? `${t.letter} · Leg ${i + 1}` : `Leg ${i + 1}`] as const)
    )
  )
  const stroke = legStroke(result.relay, index)
  return pool
    // Mixed relays swap like-for-like so the lineup stays two men and two women.
    .filter((s) => s.athleteId !== outgoing?.athleteId && (event.gender !== "X" || s.gender === outgoing?.gender))
    .map((s) => ({
      athlete: { id: s.athleteId, name: s.name, gender: s.gender },
      timeMs: slotTime(result.strokeTimes?.[s.athleteId], stroke, index)?.timeMs ?? null,
      place: places.get(s.athleteId) ?? (signedUpIds.has(s.athleteId) ? "Alternate" : null),
    }))
    .sort(
      (a, b) =>
        Number(signedUpIds.has(b.athlete.id)) - Number(signedUpIds.has(a.athlete.id)) ||
        (a.timeMs ?? Infinity) - (b.timeMs ?? Infinity) ||
        0
    )
}
