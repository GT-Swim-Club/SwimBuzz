import type { IntrasquadEventItem, IntrasquadState } from "../intrasquad"
import { formatTime } from "../format"
import { splitDistances, splitIntervals, watchesDisagree } from "./timing"
import { eventLanes } from "./view"

/** The most watches a lane's time is worked out from. */
export const MAX_WATCHES = 3

/** What one timer entered for a lane: a time, a disqualification (with or without one), or neither for a swimmer who didn't swim. */
export type WatchEntry = { ms: number | null; splitMs: number[]; dq?: boolean }

/** A timer's entry as it's listed: their time, DQ or NS. */
export const watchLabel = (entry: WatchEntry) => (entry.dq ? "DQ" : entry.ms != null ? formatTime(entry.ms) : "NS")

/** A lane's times from its timers, first entered first. Anyone's DQ counts, and anyone's time outweighs a no-show. */
export function laneFromWatches(watches: readonly WatchEntry[], splitCount: number) {
  const timed = watches.filter((w): w is WatchEntry & { ms: number } => w.ms != null)
  return {
    watchMs: timed.map((w) => w.ms),
    splitMs: timed.find((w) => splitIntervals(w.splitMs, w.ms, splitCount))?.splitMs ?? [],
    status: watches.some((w) => w.dq) ? ("DQ" as const) : timed.length === 0 && watches.length > 0 ? ("NS" as const) : null,
  }
}

type Lane = { watchMs: number[]; status: string | null; staffSet: boolean }

/** Whether a lane needs nothing more: every watch in and close together, a status, or staff's word. */
export function laneSettled(lane: Lane, watches: number): boolean {
  if (lane.status) return true
  if (lane.staffSet) return lane.watchMs.length > 0
  return lane.watchMs.length >= watches && !watchesDisagree(lane.watchMs)
}

/** Whether an event timed on phones can post itself. */
export function eventSettled(lanes: readonly Lane[], watches: number): boolean {
  return lanes.length > 0 && lanes.every((lane) => laneSettled(lane, watches))
}

/** One swim for a timer to time. */
export type TimerSwim = {
  eventId: string
  heat: number
  heats: number
  lane: number
  /** The swimmer, or the relay ("Gold A"). */
  name: string
  legs: string[]
  team: 1 | 2 | null
  /** Watches entered so far, everyone's. */
  entered: number
  /** This timer's own. */
  mine: WatchEntry | null
  /** Staff entered its time, so timers can't. */
  staffSet: boolean
}

export type TimerEvent = Pick<IntrasquadEventItem, "id" | "number" | "event" | "gender" | "isRelay" | "posted"> & {
  /** Where splits are taken; none when the meet doesn't take them. */
  splits: number[]
}

/** Everything a timer's screen shows. */
export type IntrasquadTiming = {
  version: number
  lanes: number[]
  watches: number
  teams: [string, string]
  /** The score from posted events. */
  score: [number, number]
  events: TimerEvent[]
  /** In the order they're swum. */
  swims: TimerSwim[]
}

export const swimKey = (swim: Pick<TimerSwim, "eventId" | "heat" | "lane">) => `${swim.eventId}/${swim.heat}/${swim.lane}`

/** Whether this timer can type a time for a swim: theirs to change, or one still short of watches. */
export function canTime(swim: TimerSwim, posted: boolean): boolean {
  if (swim.staffSet) return false
  return swim.mine != null || (!posted && swim.entered < MAX_WATCHES)
}

/** A lane's swims, and where its timer is up to: the first they haven't timed that still needs it. */
export function laneSwims(timing: IntrasquadTiming, lane: number) {
  const posted = new Set(timing.events.filter((e) => e.posted).map((e) => e.id))
  const swims = timing.swims.filter((s) => s.lane === lane)
  const lastMine = swims.findLastIndex((s) => s.mine != null)
  const open = (s: TimerSwim) => s.mine == null && !s.staffSet && !posted.has(s.eventId) && s.entered < timing.watches
  // Someone taking over a lane starts from the first heat short of a watch; after that, straight on from their last.
  const next = swims.findIndex((s, i) => i > lastMine && open(s))
  return { swims, next: next >= 0 ? swims[next] : (swims.find(open) ?? null), posted }
}

/** The events and swims as a timer's screen lists them; `mine` finds this timer's entry. */
export function timerSwims(
  state: IntrasquadState,
  watchesOf: (swim: { eventId: string; heat: number; lane: number }) => { entered: number; mine: WatchEntry | null }
): Pick<IntrasquadTiming, "events" | "swims"> {
  const names = new Map(state.swimmers.map((s) => [s.athleteId, s.name]))
  const events: TimerEvent[] = []
  const swims: TimerSwim[] = []
  for (const e of state.events) {
    const rows = eventLanes(state, e)
    if (rows.length === 0) continue
    events.push({
      id: e.id,
      number: e.number,
      event: e.event,
      gender: e.gender,
      isRelay: e.isRelay,
      posted: e.posted,
      splits: state.settings.splits ? splitDistances(e.event, e.isRelay) : [],
    })
    const heats = Math.max(...state.lanes.filter((l) => l.eventId === e.id).map((l) => l.heat))
    for (const row of rows) {
      swims.push({
        eventId: e.id,
        heat: row.heat,
        heats,
        lane: row.lane,
        name: row.entry.name,
        legs: row.entry.relay?.legs.map((id) => names.get(id) ?? "") ?? [],
        team: row.entry.team,
        staffSet: row.staffSet,
        ...watchesOf({ eventId: e.id, heat: row.heat, lane: row.lane }),
      })
    }
  }
  return { events, swims }
}
