import { isIntrasquadRelay, type IntrasquadCommand, type IntrasquadEventPick, type IntrasquadLaneItem, type IntrasquadState } from "../intrasquad"
import { IntrasquadError } from "./error"
import { planEvents } from "./events"
import { reorderEvents } from "./program"
import { relaySetsWith } from "./relay-sets"
import { relaySetsLost, relaysLocked } from "./relays"
import { eventLanes, numberEvents } from "./view"

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
const SIGNUP_SETTINGS = new Set(["type", "signupsOpen", "signupClosesAt", "maxEvents", "maxRelays"])

type Move = Extract<IntrasquadCommand, { type: "moveLane" }>

/** An event's lanes after trading two, or moving a swimmer to an empty one. */
export function movedLanes(state: IntrasquadState, { eventId, from, to }: Move): IntrasquadLaneItem[] {
  const event = state.events.find((e) => e.id === eventId)
  if (!event) throw new IntrasquadError("Event not found", 404)
  if (event.posted) throw new IntrasquadError("This event's results are posted")
  const rows = eventLanes(state, event)
  const heats = Math.max(0, ...rows.map((r) => r.heat))
  if (to.heat < 1 || to.heat > heats || !state.settings.lanes.includes(to.lane)) throw new IntrasquadError("No such lane")
  const at = (spot: Move["from"]) => (r: Move["from"]) => r.heat === spot.heat && r.lane === spot.lane
  const moving = rows.find(at(from))
  if (!moving) throw new IntrasquadError("That lane is empty")
  return rows.map((row) => {
    const spot = row === moving ? to : at(to)(row) ? from : row
    return {
      eventId,
      heat: spot.heat,
      lane: spot.lane,
      athleteId: row.athleteId,
      relayId: row.relayId,
      watchMs: row.watchMs,
      splitMs: row.splitMs,
      status: row.status,
      // What timers typed was for the lane as it was.
      staffSet: row.staffSet || (spot !== row && (row.watchMs.length > 0 || row.status != null)),
    }
  })
}

const withoutSets = (state: IntrasquadState, gone: { eventId: string; team: number }[]) =>
  state.relays.filter((r) => !gone.some((g) => g.eventId === r.eventId && g.team === r.team))

/** Without the relay sets any of these swimmers are on. */
const withoutRelays = (state: IntrasquadState, athleteIds: ReadonlySet<string>) =>
  withoutSets(state, relaySetsWith(state.relays, athleteIds))

/**
 * The meet as a command will leave it, to show while it's being saved. Null for the ones only the
 * server can carry out, and for any it would turn down.
 */
export function applyCommand(state: IntrasquadState, command: IntrasquadCommand): IntrasquadState | null {
  const final = state.heatSheetFinal
  /** Lanes are seeded again until the heat sheet is final. */
  const reseeded = (next: IntrasquadState) => numberEvents(final ? next : { ...next, lanes: [] })

  switch (command.type) {
    case "settings": {
      if (Object.keys(command).some((key) => !SIGNUP_SETTINGS.has(key)) || (command.signupsOpen && final)) return null
      const { signupsOpen, signupClosesAt, maxEvents, maxRelays } = { ...state.settings, ...command }
      return numberEvents({
        ...state,
        settings: { ...state.settings, signupsOpen, signupClosesAt, maxEvents, maxRelays },
        eventsOrdered: state.eventsOrdered && !command.signupsOpen,
      })
    }
    case "setBreak":
      return { ...state, events: state.events.map((e) => (e.id === command.eventId ? { ...e, breakMinutes: command.minutes } : e)) }
    case "orderEvents": {
      const events = reorderEvents(state.events, command.eventIds)
      return final || events.length !== state.events.length ? null : numberEvents({ ...state, events })
    }
    case "setEvents": {
      if (final) return null
      let plan: ReturnType<typeof planEvents>
      try {
        plan = planEvents(state, command)
      } catch {
        return null
      }
      const { removed, order, movesTo } = plan
      // Until it's saved, an event goes by its name.
      const newId = (pick: IntrasquadEventPick) => `${pick.gender} ${pick.event}`
      const gone = new Map(removed.map((e) => [e.id, e]))
      const others = <T extends { eventId: string }>(rows: T[]) => rows.filter((r) => !gone.has(r.eventId))
      return numberEvents({
        ...state,
        events: order.map((e) =>
          "id" in e ? e : { ...e, id: newId(e), number: 0, isRelay: isIntrasquadRelay(e.event), posted: false }
        ),
        swimmers: state.swimmers.map((s) => ({
          ...s,
          entries: s.entries.flatMap((entry) => {
            const from = gone.get(entry.eventId)
            if (!from) return [entry]
            const to = movesTo(from, s.gender)
            return to ? [{ ...entry, eventId: newId(to) }] : []
          }),
        })),
        relays: others(state.relays),
        lanes: others(state.lanes),
      })
    }
    case "removeSwimmer":
      if (final) return null
      return reseeded({
        ...state,
        swimmers: state.swimmers.filter((s) => s.athleteId !== command.athleteId),
        relays: withoutSets(state, relaySetsLost(state, command.athleteId, state.events.map((e) => e.id))),
      })
    case "scratch": {
      const { athleteId, eventId, scratched } = command
      return reseeded({
        ...state,
        swimmers: state.swimmers.map((s) => {
          if (s.athleteId !== athleteId) return s
          return eventId ? { ...s, entries: s.entries.map((e) => (e.eventId === eventId ? { ...e, scratched } : e)) } : { ...s, scratched }
        }),
        relays:
          scratched && !final
            ? withoutSets(state, relaySetsLost(state, athleteId, eventId ? [eventId] : state.events.map((e) => e.id)))
            : state.relays,
      })
    }
    case "lockTeam":
      return {
        ...state,
        swimmers: state.swimmers.map((s) => (s.athleteId === command.athleteId ? { ...s, teamLocked: command.locked } : s)),
      }
    case "clearTeams":
      if (final) return null
      return reseeded({ ...state, swimmers: state.swimmers.map((s) => ({ ...s, team: null, teamLocked: false })), relays: [] })
    case "setTeams": {
      const teams = new Map(command.teams.map((t) => [t.athleteId, t.team]))
      const moving = new Set(state.swimmers.filter((s) => (teams.get(s.athleteId) ?? s.team) !== s.team).map((s) => s.athleteId))
      const relays = withoutRelays(state, moving)
      if (final && relays.length !== state.relays.length) return null
      return reseeded({
        ...state,
        swimmers: state.swimmers.map((s) => ({ ...s, team: teams.get(s.athleteId) ?? s.team })),
        relays,
      })
    }
    case "saveRelays": {
      const locked = command.sets.some(({ eventId, team }) => {
        const event = state.events.find((e) => e.id === eventId)
        return !event || relaysLocked(state, event, team)
      })
      if (locked) return null
      const relays = command.sets.flatMap(({ eventId, team, relays }) =>
        relays.map(({ legs, seedMs, customMs = [] }, i) => {
          const letter = LETTERS[i]
          const saved = state.relays.find((r) => r.eventId === eventId && r.team === team && r.letter === letter)
          return { id: saved?.id ?? `${eventId}-${team}-${letter}`, eventId, team, letter, legs, seedMs, customMs }
        })
      )
      const replaced = (row: { eventId: string; team: number }) =>
        command.sets.some((set) => set.eventId === row.eventId && set.team === row.team)
      return numberEvents({
        ...state,
        relays: [...state.relays.filter((r) => !replaced(r)), ...relays],
        lanes: final ? state.lanes : state.lanes.filter((l) => !command.sets.some((set) => set.eventId === l.eventId)),
      })
    }
    case "moveLane":
      try {
        const lanes = movedLanes(state, command)
        return { ...state, lanes: [...state.lanes.filter((l) => l.eventId !== command.eventId), ...lanes] }
      } catch {
        return null
      }
    case "postEvent":
      return { ...state, events: state.events.map((e) => (e.id === command.eventId ? { ...e, posted: command.posted } : e)) }
    default:
      return null
  }
}
