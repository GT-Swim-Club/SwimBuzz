import { canonicalizeStrokeEvent, parseSwimTime } from "@/lib/swim/swim-parse"
import { canonicalRelayEvent } from "@/lib/meet/relay-builder"
import { isRelaySignupEvent } from "@/lib/meet/meet-signup"

/** One event's champion, 8th, 16th and 24th place times across all teams ("1:52.46"), any of them null. */
export type PlaceTimes = {
  champion: string | null
  /** 8th place in prelims (making the A final), or a timed final's 8th. */
  eighth: string | null
  /** 16th place in prelims (making the B final), or a timed final's 16th. */
  sixteenth: string | null
  /** 24th place in prelims (making the C final), or a timed final's 24th. */
  twentyFourth: string | null
}

export type PlaceTimesEvent = PlaceTimes & {
  /** "X" for a mixed relay. */
  gender: "F" | "M" | "X"
  /** As the results print it: "100 Back", "200 Medley Relay". */
  event: string
  relay: boolean
  /**
   * An individual event's whole field: every placed time from the round its 8th–24th come
   * from (prelims, or the timed final), fastest first. Missing on imports from before it was kept.
   */
  field?: string[]
}

/** `Meet.placeTimes`: from the meet's last results PDF import. */
export type MeetPlaceTimes = { importedAt: string; events: PlaceTimesEvent[] }

const time = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null)

/** The parser's `place_times` (or a stored `Meet.placeTimes`'s events), keeping only well-formed entries. */
export function coercePlaceTimesEvents(value: unknown): PlaceTimesEvent[] {
  if (!Array.isArray(value)) return []
  const out: PlaceTimesEvent[] = []
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue
    const r = raw as Record<string, unknown>
    const gender = r.gender === "F" || r.gender === "M" || r.gender === "X" ? r.gender : null
    const event = typeof r.event === "string" ? r.event.trim() : ""
    if (!gender || !event) continue
    const entry: PlaceTimesEvent = {
      gender,
      event,
      relay: r.relay === true,
      champion: time(r.champion),
      eighth: time(r.eighth),
      sixteenth: time(r.sixteenth),
      twentyFourth: time(r.twentyFourth),
    }
    const field = Array.isArray(r.field) ? r.field.flatMap((t) => time(t) ?? []) : []
    if (field.length > 0) entry.field = field
    // Imports from before 16th was kept: an individual event's comes from its field (fastest first).
    if (!entry.sixteenth && !("sixteenth" in r) && field.length >= 16) entry.sixteenth = field[15]
    if (entry.champion || entry.eighth || entry.sixteenth || entry.twentyFourth) out.push(entry)
  }
  return out
}

export function coerceMeetPlaceTimes(value: unknown): MeetPlaceTimes | null {
  if (!value || typeof value !== "object") return null
  const v = value as Record<string, unknown>
  const events = coercePlaceTimesEvents(v.events)
  return events.length > 0 ? { importedAt: typeof v.importedAt === "string" ? v.importedAt : "", events } : null
}

/**
 * Matching key for an event in either spelling: an order of events' "50 Backstroke" or
 * "4x50 Mixed Free Relay" and the results' "50 Back" or "200 Free Relay".
 */
function eventKey(event: string, relay: boolean): string {
  return (relay ? `R|${canonicalRelayEvent(event)}` : canonicalizeStrokeEvent(event)).toLowerCase()
}

/**
 * Looks up an order of events row's times for one side: `gender` is the column's (F / M), and a
 * mixed relay ("4x50 Mixed Free Relay") reads its mixed (X) times on both sides.
 */
export function placeTimesLookup(
  placeTimes: MeetPlaceTimes | null
): (gender: "F" | "M", event: string) => PlaceTimes | null {
  const byKey = new Map<string, PlaceTimes>()
  for (const entry of placeTimes?.events ?? []) {
    const key = `${entry.gender}|${eventKey(entry.event, entry.relay)}`
    if (!byKey.has(key)) byKey.set(key, entry)
  }
  return (gender, event) => {
    const relay = isRelaySignupEvent(event)
    const side = relay && /\b(mixed|co-?ed)\b/i.test(event) ? "X" : gender
    return byKey.get(`${side}|${eventKey(event, relay)}`) ?? null
  }
}

/**
 * Looks up an order of events row's Nationals cut for one side ("25.99", or the standard's note when
 * it has one instead), matching either spelling as `placeTimesLookup` does. Mixed relays have none.
 */
export function cutTimeLookup(
  cuts: { event: string; gender: "F" | "M"; isRelay: boolean; display: string }[]
): (gender: "F" | "M", event: string) => string | null {
  const byKey = new Map<string, string>()
  for (const cut of cuts) {
    const key = `${cut.gender}|${eventKey(cut.event, cut.isRelay)}`
    if (!byKey.has(key)) byKey.set(key, cut.display)
  }
  return (gender, event) => {
    const relay = isRelaySignupEvent(event)
    if (relay && /\b(mixed|co-?ed)\b/i.test(event)) return null
    return byKey.get(`${gender}|${eventKey(event, relay)}`) ?? null
  }
}

/**
 * Where a time would have placed in an individual event's field (`PlaceTimesEvent.field`): one
 * more than the times faster than it, so tying a place's time takes that place. Null for an event
 * without a stored field.
 */
export function fieldPlaceLookup(
  placeTimes: MeetPlaceTimes | null
): (gender: "F" | "M", event: string, timeMs: number) => number | null {
  const fields = new Map<string, number[]>()
  for (const entry of placeTimes?.events ?? []) {
    if (entry.relay || entry.gender === "X" || !entry.field?.length) continue
    const key = `${entry.gender}|${eventKey(entry.event, false)}`
    if (fields.has(key)) continue
    const ms = entry.field.flatMap((t) => parseSwimTime(t) ?? []).sort((a, b) => a - b)
    if (ms.length > 0) fields.set(key, ms)
  }
  return (gender, event, timeMs) => {
    const field = fields.get(`${gender}|${eventKey(event, false)}`)
    if (!field) return null
    // Binary search for the first time not faster than this one.
    let lo = 0
    let hi = field.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (field[mid] < timeMs) lo = mid + 1
      else hi = mid
    }
    return lo + 1
  }
}
