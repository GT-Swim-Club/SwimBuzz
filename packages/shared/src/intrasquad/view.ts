import { compareIntrasquadEvents, INTRASQUAD_RELAY_MIN } from "../index"
import type {
  IntrasquadEventItem,
  IntrasquadLaneItem,
  IntrasquadRelayItem,
  IntrasquadState,
  IntrasquadSwimmerItem,
} from "../index"
import type { BalanceRelay, BalanceSwimmer } from "./balance"
import type { OrderEvent } from "./order"
import { relayLegTimes } from "./entry-times"
import { formatTime } from "../format"
import { projectRelays, relayLegEvents } from "./relay-projection"
import { placeRows, scoreEvent, teamTotals, type Placed, type ScoredRow, type ScoringEvent, type TeamTotals } from "./scoring"
import { seedHeats } from "./seeding"
import { officialTime } from "./timing"

/** The state read as staff see it: entries, heats and scores. Shared by the pages, PDFs and publishing. */

export type EventEntry = {
  /** The athlete's id, or the relay's. */
  key: string
  athleteId: string | null
  relay: IntrasquadRelayItem | null
  name: string
  gender: "F" | "M" | null
  team: 1 | 2 | null
  /** Its seed; a guess for a relay without a time, only to place it (show `entryTime`). */
  seedMs: number
}

export type LaneRow = IntrasquadLaneItem & {
  entry: EventEntry
  timeMs: number | null
}

export function teamName(state: Pick<IntrasquadState, "settings">, team: number | null): string | null {
  return team === 1 ? state.settings.teamOne : team === 2 ? state.settings.teamTwo : null
}

export function indexState(state: IntrasquadState) {
  const swimmers = new Map(state.swimmers.map((s) => [s.athleteId, s]))
  const names = new Map(state.roster.map((a) => [a.athleteId, a.name]))
  for (const s of state.swimmers) names.set(s.athleteId, s.name)
  return { swimmers, names }
}

/** A swimmer's time for an event: the coach's when there is one. */
export function entrySeed(swimmer: IntrasquadSwimmerItem, eventId: string): number | null {
  const entry = swimmer.entries.find((e) => e.eventId === eventId)
  return entry ? (entry.coachSeedMs ?? entry.seedMs) : null
}

export function isScratched(swimmer: IntrasquadSwimmerItem | undefined, eventId: string): boolean {
  return !swimmer || swimmer.scratched || Boolean(swimmer.entries.find((e) => e.eventId === eventId)?.scratched)
}

/** About what a relay with someone who has no time would swim. */
function guessedSeed(state: IntrasquadState, event: IntrasquadEventItem, relay: IntrasquadRelayItem): number {
  const names = relayLegEvents(event.event)
  const times = relayLegTimes(state, event)
  const legs = relay.legs.map((id, i) => relay.customMs[i] || times[id]?.[names[i] ?? names[0]] || 0)
  const missing = Math.max(...legs) * 1.05 || parseInt(names[0], 10) * 800
  return Math.round(legs.reduce((sum, ms) => sum + (ms || missing), 0))
}

/** An entry's seed time as it's shown. */
export function entryTime(entry: EventEntry): string {
  return entry.relay?.seedMs === 0 ? "NT" : formatTime(entry.seedMs)
}

/** Who's swimming an event, fastest first: scratches left out. */
export function eventEntries(state: IntrasquadState, event: IntrasquadEventItem): EventEntry[] {
  if (event.isRelay) {
    return state.relays
      .filter((r) => r.eventId === event.id)
      .map((relay) => ({
        key: relay.id,
        athleteId: null,
        relay,
        name: `${teamName(state, relay.team)} ${relay.letter}`,
        gender: null,
        team: relay.team,
        seedMs: relay.seedMs || guessedSeed(state, event, relay),
      }))
      .sort((a, b) => a.seedMs - b.seedMs || a.name.localeCompare(b.name))
  }
  return state.swimmers
    .flatMap((s) => {
      const seedMs = entrySeed(s, event.id)
      if (seedMs == null || isScratched(s, event.id)) return []
      return [{ key: s.athleteId, athleteId: s.athleteId, relay: null, name: s.name, gender: s.gender, team: s.team, seedMs }]
    })
    .sort((a, b) => a.seedMs - b.seedMs || a.name.localeCompare(b.name))
}

/** Whether anyone's swimming an event: an entry, or for a relay enough sign-ups (or one a coach built). */
export function eventHappens(state: IntrasquadState, event: IntrasquadEventItem): boolean {
  if (eventEntries(state, event).length > 0) return true
  if (!event.isRelay) return false
  const signedUp = state.swimmers.filter((s) => s.entries.some((e) => e.eventId === event.id) && !isScratched(s, event.id))
  return signedUp.length >= INTRASQUAD_RELAY_MIN
}

/** The events the meet will swim: all of them once the heat sheet is final, before that the ones entered. */
export function swumEvents(state: IntrasquadState): IntrasquadEventItem[] {
  return state.heatSheetFinal ? state.events : state.events.filter((e) => eventHappens(state, e))
}

/** Events in order and numbered without gaps for the ones nobody entered, which go last. No numbers until there's an order. */
export function numberEvents(state: IntrasquadState): IntrasquadState {
  if (state.heatSheetFinal) return state
  const swum = state.eventsOrdered ? swumEvents(state).map((e, i) => ({ ...e, number: i + 1 })) : []
  const swumIds = new Set(swum.map((e) => e.id))
  const rest = state.events.filter((e) => !swumIds.has(e.id)).map((e) => ({ ...e, number: 0 }))
  return { ...state, events: [...swum, ...rest.sort(compareIntrasquadEvents)] }
}

/** An event's lanes: as stored, else seeded from its entries. A scratch's lane is left out, so it reads empty. */
export function eventLanes(state: IntrasquadState, event: IntrasquadEventItem): LaneRow[] {
  const entries = eventEntries(state, event)
  const byKey = new Map(entries.map((e) => [e.key, e]))
  const stored = state.lanes.filter((l) => l.eventId === event.id)
  const lanes: IntrasquadLaneItem[] =
    stored.length > 0
      ? stored
      : seedHeats(entries, state.settings.lanes).map((s) => ({
          eventId: event.id,
          heat: s.heat,
          lane: s.lane,
          athleteId: event.isRelay ? null : s.key,
          relayId: event.isRelay ? s.key : null,
          watchMs: [],
          splitMs: [],
          status: null,
          staffSet: false,
        }))
  return lanes
    .flatMap((lane) => {
      const entry = byKey.get((lane.relayId ?? lane.athleteId)!)
      return entry ? [{ ...lane, entry, timeMs: lane.status ? null : officialTime(lane.watchMs) }] : []
    })
    .sort((a, b) => a.heat - b.heat || a.lane - b.lane)
}

export function heatCount(state: IntrasquadState, event: IntrasquadEventItem, rows: LaneRow[]): number {
  const stored = state.lanes.filter((l) => l.eventId === event.id).map((l) => l.heat)
  return Math.max(0, ...stored, ...rows.map((r) => r.heat))
}

const scoredRow = (entry: EventEntry, ms: number): ScoredRow => ({
  key: entry.key,
  ms,
  team: entry.team,
  gender: entry.gender,
})

function seededEvent(state: IntrasquadState, event: IntrasquadEventItem): ScoringEvent {
  return {
    gender: event.gender,
    isRelay: event.isRelay,
    rows: eventEntries(state, event).map((e) => scoredRow(e, e.seedMs)),
  }
}

/** The score if everyone swam their entry time. */
export function projectedTotals(state: IntrasquadState): TeamTotals & { relays: [number, number] } {
  const individual = teamTotals(state.events.filter((e) => !e.isRelay).map((e) => seededEvent(state, e)), state.scoring, state.scoreByGender)
  const relays = teamTotals(state.events.filter((e) => e.isRelay).map((e) => projectedRelay(state, e)), state.scoring, state.scoreByGender)
  const sum = (team: 0 | 1) => Math.round((individual.combined[team] + relays.combined[team]) * 100) / 100
  return { ...individual, relays: relays.combined, combined: [sum(0), sum(1)] }
}

function relayGuess(state: IntrasquadState, event: IntrasquadEventItem) {
  const swimmers = state.swimmers.filter((s) => s.entries.some((e) => e.eventId === event.id) && !isScratched(s, event.id))
  return projectRelays(event, swimmers.map((s) => ({ id: s.athleteId, gender: s.gender })), relayLegTimes(state, event))
}

const guessedRows = (team: 1 | 2, times: number[]): ScoredRow[] => times.map((ms, i) => ({ key: `${team}-${i}`, ms, team, gender: null }))

/** A relay by its seed times; a team yet to build theirs counts with the relays its sign-ups would make. */
function projectedRelay(state: IntrasquadState, event: IntrasquadEventItem): ScoringEvent {
  const built = seededEvent(state, event)
  if (!eventHappens(state, event)) return built
  const teams = new Map(state.swimmers.map((s) => [s.athleteId, s.team]))
  const missing = ([1, 2] as const).filter((team) => !built.rows.some((r) => r.team === team))
  if (missing.length === 0) return built
  const guess = relayGuess(state, event)
  return { ...built, rows: [...built.rows, ...missing.flatMap((team) => guessedRows(team, guess.times((id) => teams.get(id) === team)))] }
}

/** What balancing needs of the relays: they're built after the teams, so always as the sign-ups would make them. */
export function balanceRelays(state: IntrasquadState): BalanceRelay[] {
  return state.events
    .filter((e) => e.isRelay && eventHappens(state, e))
    .map((event) => {
      const guess = relayGuess(state, event)
      return {
        swimmerIds: guess.swimmerIds,
        gender: event.gender,
        lead: (teamOf) => {
          const [one, two] = ([1, 2] as const).map((team) => guess.times((id) => teamOf(id) === team))
          const placed = placeRows([...guessedRows(1, one), ...guessedRows(2, two)], state.scoring.relay)
          let points = 0
          for (const [key, { points: scored }] of placed) points += key.startsWith("1") ? scored : -scored
          return { points, relays: one.length - two.length }
        },
      }
    })
}

/** Swimmers as the team balancer wants them, with the individual points their entry times would score. */
export function balanceSwimmers(state: IntrasquadState): BalanceSwimmer[] {
  const points = new Map<string, number>()
  for (const event of state.events) {
    if (event.isRelay) continue
    for (const [id, placed] of scoreEvent(seededEvent(state, event), state.scoring, state.scoreByGender)) {
      points.set(id, (points.get(id) ?? 0) + placed.points)
    }
  }
  return state.swimmers
    .filter((s) => !s.scratched)
    .map((s) => ({
      id: s.athleteId,
      gender: s.gender,
      points: points.get(s.athleteId) ?? 0,
      eventIds: s.entries.filter((e) => !e.scratched).map((e) => e.eventId),
      team: s.team,
      locked: s.teamLocked,
    }))
}

/** An event's results from its times: places and points by entry key. */
export function eventResults(state: IntrasquadState, event: IntrasquadEventItem, rows: LaneRow[]): Map<string, Placed> {
  const timed = rows.filter((r) => r.timeMs != null)
  return scoreEvent(
    { gender: event.gender, isRelay: event.isRelay, rows: timed.map((r) => scoredRow(r.entry, r.timeMs!)) },
    state.scoring,
    state.scoreByGender
  )
}

/** The score from posted events. */
export function postedTotals(state: IntrasquadState): TeamTotals {
  return teamTotals(
    state.events
      .filter((e) => e.posted)
      .map((event) => ({
        gender: event.gender,
        isRelay: event.isRelay,
        rows: eventLanes(state, event)
          .filter((r) => r.timeMs != null)
          .map((r) => scoredRow(r.entry, r.timeMs!)),
      })),
    state.scoring,
    state.scoreByGender
  )
}

/** Overall places, for a sheet that lists everyone in one order. */
export function seedRanks(entries: EventEntry[]): Map<string, number> {
  return new Map([...placeRows(entries.map((e) => ({ key: e.key, ms: e.seedMs })), [])].map(([key, p]) => [key, p.place]))
}

/** An entry time this far from the swimmer's best, either way, gets a second look. */
const SUSPECT_SHARE = 0.05

/** Why an entry time is worth checking, or null: "fast" or "slow" against the best, or no best at all. */
export function seedCheck(seedMs: number, bestMs: number | undefined): "fast" | "slow" | "none" | null {
  if (bestMs == null) return "none"
  if (seedMs < bestMs * (1 - SUSPECT_SHARE)) return "fast"
  return seedMs > bestMs * (1 + SUSPECT_SHARE) ? "slow" : null
}

/** The events being swum, as the order of events weighs them: each heat's swimmers and its slowest entry time. */
export function orderInput(state: IntrasquadState): OrderEvent[] {
  return swumEvents(state).map((event) => {
    const rows = eventLanes(state, event)
    const breakMs = (event.breakMinutes ?? 0) * 60_000
    const noBreak = event.breakMinutes === 0
    if (rows.length === 0) {
      // A relay still to be built: anyone signed up may swim it.
      const swimmers = state.swimmers.filter((s) => s.entries.some((e) => e.eventId === event.id) && !isScratched(s, event.id))
      return { id: event.id, breakMs, noBreak, heats: [{ swimmers: swimmers.map((s) => s.athleteId), swimMs: parseInt(event.event, 10) * 600 }] }
    }
    return {
      id: event.id,
      breakMs,
      noBreak,
      heats: [...new Set(rows.map((r) => r.heat))].map((heat) => {
        const inHeat = rows.filter((r) => r.heat === heat)
        return {
          swimmers: inHeat.flatMap((r) => r.entry.relay?.legs ?? [r.entry.key]),
          swimMs: Math.max(...inHeat.map((r) => r.entry.seedMs)),
        }
      }),
    }
  })
}

/** The events a new order is made from: without breaks, which were for the old one. */
export const newOrderInput = (state: IntrasquadState): OrderEvent[] => orderInput(state).map((e) => ({ ...e, breakMs: 0 }))
