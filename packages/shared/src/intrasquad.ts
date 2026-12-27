import { INDIVIDUAL_SWIM_EVENTS, RELAY_SWIM_EVENTS } from "./swim-events"

/** A meet run in the app: sign-ups, teams, relays, heats, times and results. */

export type IntrasquadEventGender = "F" | "M" | "X"

/** An event by what it is, whether or not the meet has it. */
export type IntrasquadEventPick = { event: string; gender: IntrasquadEventGender }

export type IntrasquadSettings = {
  /** Lane numbers in use, in order: [4, 5, 6, 7]. */
  lanes: number[]
  splits: boolean
  /** Timers type times on their phones; otherwise they write them on printed sheets. */
  phoneTiming: boolean
  /** Swims the odd lanes. */
  teamOne: string
  /** Swims the even lanes. */
  teamTwo: string
}

export const DEFAULT_INTRASQUAD_SETTINGS: IntrasquadSettings = {
  lanes: [1, 2, 3, 4, 5, 6, 7, 8],
  splits: false,
  phoneTiming: true,
  teamOne: "Gold",
  teamTwo: "White",
}

export const INTRASQUAD_LANE_CHOICES: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

export type IntrasquadSignupSettings = {
  signupsOpen: boolean
  signupClosesAt: string | null
  maxEvents: number | null
  maxRelays: number | null
}

export type IntrasquadEventItem = {
  id: string
  /** Its place in the order of events; 0 until there's an order, or when nobody's swimming it. */
  number: number
  event: string
  gender: IntrasquadEventGender
  isRelay: boolean
  posted: boolean
  /** Minutes of break after it; 0 when a suggested one was turned down. */
  breakMinutes?: number | null
}

export type IntrasquadEntryItem = {
  eventId: string
  /** The swimmer's own time; null for a relay, or when a coach entered them. */
  seedMs: number | null
  /** A coach's time, used in its place. */
  coachSeedMs: number | null
  /** For a relay, what they'd go on each different leg, 0 for a stroke they won't swim; empty when they gave none. */
  legMs: number[]
  scratched: boolean
}

/** An entry as it's sent to be saved. Without `legMs` a relay's times stay as they were. */
export type IntrasquadEntryInput = { eventId: string; seedMs: number | null; legMs?: number[] }

export type IntrasquadSwimmerItem = {
  id: string
  athleteId: string
  name: string
  gender: "F" | "M"
  team: 1 | 2 | null
  teamLocked: boolean
  scratched: boolean
  entries: IntrasquadEntryItem[]
}

export type IntrasquadRelayItem = {
  id: string
  eventId: string
  team: 1 | 2
  letter: string
  legs: string[]
  /** A coach's own time for each leg, 0 (or missing) where the swimmer's time on record is used. */
  customMs: number[]
  seedMs: number
}

export type IntrasquadLaneItem = {
  eventId: string
  heat: number
  lane: number
  athleteId: string | null
  relayId: string | null
  watchMs: number[]
  splitMs: number[]
  status: "NS" | "DQ" | null
  /** Staff entered or changed these times, so timers can't. */
  staffSet: boolean
}

/** Everything staff see while running the meet. */
export type IntrasquadState = {
  meetId: string
  /** Goes up with every change to the meet. */
  version: number
  timeZone: string
  course: string
  scoreByGender: boolean
  scoring: { individual: number[]; relay: number[] }
  settings: IntrasquadSettings & IntrasquadSignupSettings
  /** The order of events is made, once sign-ups are done. */
  eventsOrdered: boolean
  heatSheetFinal: boolean
  events: IntrasquadEventItem[]
  swimmers: IntrasquadSwimmerItem[]
  relays: IntrasquadRelayItem[]
  /** Lanes as stored; an event still open to changes may have none and is seeded from its entries. */
  lanes: IntrasquadLaneItem[]
  /** The season's roster, for adding swimmers and naming relay legs. */
  roster: { athleteId: string; name: string; nameLastFirst: string; gender: "F" | "M" }[]
  /** Best times by athlete id, then event name, in the meet's course. */
  bests: Record<string, Record<string, number>>
  /** Everyone swimming's best relay leg times of the last year (splits too), by athlete id then event name. */
  legTimes: Record<string, Record<string, number>>
}

export type IntrasquadCommand =
  | ({ type: "settings" } & Partial<IntrasquadSettings & IntrasquadSignupSettings>)
  /** Take events out of the meet and put others in. */
  | { type: "setEvents"; add: IntrasquadEventPick[]; remove: IntrasquadEventPick[] }
  /** Phones that haven't updated the app still send these two. */
  | { type: "addEvents"; events: IntrasquadEventPick[] }
  | { type: "removeEvent"; eventId: string }
  /** Put the events in the order that rests everyone best, and close sign-ups. */
  | { type: "makeOrder" }
  /** A break after an event, or none; 0 turns down a suggested one. */
  | { type: "setBreak"; eventId: string; minutes: number | null }
  /** Move events by hand. Breaks stay in their spots. */
  | { type: "orderEvents"; eventIds: string[] }
  | { type: "saveSwimmer"; athleteId: string; entries: IntrasquadEntryInput[] }
  | { type: "removeSwimmer"; athleteId: string }
  | { type: "scratch"; athleteId: string; eventId?: string; scratched: boolean }
  | { type: "balance" }
  /** Take everyone off their team and unlock them; relays go too, as each is one team's. */
  | { type: "clearTeams" }
  | { type: "setTeams"; teams: { athleteId: string; team: 1 | 2 }[] }
  | { type: "lockTeam"; athleteId: string; locked: boolean }
  /** Each set replaces one team's relays in one event. */
  | { type: "saveRelays"; sets: { eventId: string; team: 1 | 2; relays: { legs: string[]; seedMs: number; customMs?: number[] }[] }[] }
  | { type: "moveLane"; eventId: string; from: { heat: number; lane: number }; to: { heat: number; lane: number } }
  | { type: "finalizeHeats"; final: boolean }
  | {
      type: "saveTimes"
      eventId: string
      heat: number
      lanes: { lane: number; watchMs: number[]; splitMs: number[]; status: "NS" | "DQ" | null }[]
    }
  | { type: "postEvent"; eventId: string; posted: boolean }

/** What an athlete needs to sign up. */
export type IntrasquadSignup = {
  open: boolean
  closesAt: string | null
  timeZone: string
  maxEvents: number | null
  maxRelays: number | null
  /** On the season's roster; staff who don't swim aren't. */
  eligible: boolean
  events: IntrasquadEventItem[]
  /** `locked`: a coach set the time. */
  entries: { eventId: string; seedMs: number | null; legMs: number[]; locked: boolean }[]
  /** Best time by event name, the swims of a relay's legs too. */
  bests: Record<string, number>
  /** The same from the season before the meet's. */
  lastSeason: Record<string, number>
}

/** "Women 50 Free", "Mixed 200 Medley Relay". */
export function intrasquadEventName(event: { event: string; gender: IntrasquadEventGender }): string {
  return `${event.gender === "F" ? "Women" : event.gender === "M" ? "Men" : "Mixed"} ${event.event}`
}

/**
 * An event as a swimmer picks it. A mixed relay is a different event from the women's or men's, so relays
 * say which; an individual event is the same swim either way.
 */
export function intrasquadEntryName(event: { event: string; gender: IntrasquadEventGender; isRelay: boolean }): string {
  return event.isRelay ? intrasquadEventName(event) : event.event
}

export const isIntrasquadRelay = (event: string) => / Relay$/i.test(event)

const STROKES = ["Free", "Back", "Breast", "Fly", "IM", "Free Relay", "Medley Relay"]
const GENDERS: IntrasquadEventGender[] = ["F", "M", "X"]

/** By stroke, then distance, relays last: how events are listed until they have an order. */
export function compareIntrasquadEvents(
  a: { event: string; gender?: IntrasquadEventGender },
  b: { event: string; gender?: IntrasquadEventGender }
): number {
  const stroke = (name: string) => STROKES.indexOf(name.replace(/^\d+ /, ""))
  return (
    stroke(a.event) - stroke(b.event) ||
    parseInt(a.event, 10) - parseInt(b.event, 10) ||
    GENDERS.indexOf(a.gender ?? "X") - GENDERS.indexOf(b.gender ?? "X")
  )
}

const METERS_EVENTS: Record<string, string> = { "500 Free": "400 Free", "1000 Free": "800 Free", "1650 Free": "1500 Free" }

/** Every event an intrasquad can offer in its pool: yards or meters distances, and no 25s or 100 IM long course. */
export function intrasquadEventChoices(course: string): string[] {
  const yards = [...INDIVIDUAL_SWIM_EVENTS, ...RELAY_SWIM_EVENTS].filter((event) => event !== "400 Free")
  const events = course === "SCY" ? yards : yards.map((event) => METERS_EVENTS[event] ?? event)
  return events
    .filter((event) => course !== "LCM" || !/^25 |^100 (IM|.*Relay)$/.test(event))
    .sort((a, b) => compareIntrasquadEvents({ event: a }, { event: b }))
}

/** Sign-ups a relay needs to be swum. */
export const INTRASQUAD_RELAY_MIN = 4
