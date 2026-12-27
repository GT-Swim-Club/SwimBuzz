import { formatTime } from "../format"
import { intrasquadEntryName, type IntrasquadEntryInput, type IntrasquadEventItem, type IntrasquadState } from "../intrasquad"
import { parseTypedTime } from "../typed-time"
import { relayLegEvents, type LegTimes } from "./relay-projection"

/** The times an entry is made with: the swimmer's for an individual event, or what they'd go on a relay's legs. */

type EntryEvent = Pick<IntrasquadEventItem, "id" | "event" | "gender" | "isRelay">

/** The swims an entry takes a time for: the event itself, or each different leg of a relay. */
export const entrySwims = (event: Pick<EntryEvent, "event" | "isRelay">): string[] =>
  event.isRelay ? relayLegEvents(event.event) : [event.event]

/** "50 Back" → "Back". */
const strokeName = (swim: string) => swim.replace(/^\d+ /, "")

/** A relay entry's times as they're listed: "25.10", or "Breast 33.10, Free 25.10". Empty when none were given. */
export function relayTimesLabel(event: Pick<EntryEvent, "event" | "isRelay">, legMs: readonly number[]): string {
  const swims = entrySwims(event)
  return swims
    .flatMap((swim, i) => (legMs[i] ? [swims.length > 1 ? `${strokeName(swim)} ${formatTime(legMs[i])}` : formatTime(legMs[i])] : []))
    .join(", ")
}

const LEG_TAGS: Record<string, string> = { Back: "BK", Breast: "BR", Fly: "FL", Free: "FR" }

/** One leg time given for a relay. `tag` is its stroke, or null when every leg is the same. */
export type RelayLegTag = { tag: string | null; swim: string; ms: number }

/** A relay entry's times where there's little room: "BR" and 33.10. */
export function relayLegTags(event: Pick<EntryEvent, "event" | "isRelay">, legMs: readonly number[]): RelayLegTag[] {
  const swims = entrySwims(event)
  return swims.flatMap((swim, i) =>
    legMs[i] ? [{ tag: swims.length > 1 ? (LEG_TAGS[strokeName(swim)] ?? strokeName(swim)) : null, swim, ms: legMs[i] }] : []
  )
}

/** What's typed on an entry form: the events picked, by id, each with a box per swim. */
export type TypedTimes = Record<string, string[]>

export function typedTimes(
  events: readonly EntryEvent[],
  entries: readonly { eventId: string; seedMs: number | null; legMs: readonly number[] }[]
): TypedTimes {
  const byId = new Map(events.map((e) => [e.id, e]))
  return Object.fromEntries(
    entries.flatMap(({ eventId, seedMs, legMs }) => {
      const event = byId.get(eventId)
      if (!event) return []
      const ms = event.isRelay ? legMs : [seedMs]
      return [[eventId, entrySwims(event).map((_, i) => (ms[i] ? formatTime(ms[i]) : ""))]]
    })
  )
}

/** Pick an event, or drop it. A relay starts with the times already typed for the same swims. */
export function toggleTyped(events: readonly EntryEvent[], typed: TypedTimes, event: EntryEvent): TypedTimes {
  const { [event.id]: had, ...rest } = typed
  if (had) return rest
  const already = (swim: string) =>
    events.flatMap((e) => entrySwims(e).flatMap((name, i) => (name === swim && typed[e.id]?.[i]) || [])).find((text) => text.trim())
  return { ...typed, [event.id]: entrySwims(event).map((swim) => (event.isRelay ? (already(swim) ?? "") : "")) }
}

/** The form as entries to save, or what's missing. Athletes give a time for their relays; coaches needn't. */
export function readTyped(
  events: readonly EntryEvent[],
  typed: TypedTimes,
  relayTimesRequired: boolean
): { entries: IntrasquadEntryInput[] } | { error: string } {
  const entries: IntrasquadEntryInput[] = []
  for (const event of events) {
    const texts = typed[event.id]
    if (!texts) continue
    const swims = entrySwims(event)
    const name = intrasquadEntryName(event)
    const ms = texts.map((text) => (text.trim() ? parseTypedTime(text) : 0))
    if (!event.isRelay) {
      if (!ms[0]) return { error: `Enter a time for ${event.event}` }
      entries.push({ eventId: event.id, seedMs: ms[0] })
      continue
    }
    const wrong = ms.indexOf(null)
    if (wrong >= 0) return { error: `Check the ${swims[wrong]} time for the ${name}` }
    const given = ms.some(Boolean)
    if (relayTimesRequired && !given) {
      return { error: swims.length > 1 ? `Enter a time for a stroke in the ${name}` : `Enter a ${swims[0]} time for the ${name}` }
    }
    entries.push({ eventId: event.id, seedMs: null, legMs: given ? (ms as number[]) : [] })
  }
  return { entries }
}

const relayEntries = (state: IntrasquadState, event: Pick<IntrasquadEventItem, "id">) =>
  state.swimmers.flatMap((s) => {
    const legMs = s.entries.find((e) => e.eventId === event.id)?.legMs
    return legMs?.some(Boolean) ? [{ id: s.athleteId, legMs }] : []
  })

/**
 * The relay times given at sign-up, by athlete id then stroke ("back"), for the relay builder. A swimmer
 * who's here only swims the strokes listed; one who isn't gave none, and goes by their times on record.
 */
export function enteredLegTimes(state: IntrasquadState, event: Pick<IntrasquadEventItem, "id" | "event">): LegTimes {
  const strokes = relayLegEvents(event.event).map((swim) => strokeName(swim).toLowerCase())
  return Object.fromEntries(
    relayEntries(state, event).map(({ id, legMs }) => [
      id,
      Object.fromEntries(strokes.flatMap((stroke, i) => (legMs[i] ? [[stroke, legMs[i]]] : []))),
    ])
  )
}

/** Leg times for one relay, by athlete id then event name: what they entered, else what's on record. */
export function relayLegTimes(state: IntrasquadState, event: Pick<IntrasquadEventItem, "id" | "event">): LegTimes {
  const swims = relayLegEvents(event.event)
  return {
    ...state.legTimes,
    ...Object.fromEntries(
      relayEntries(state, event).map(({ id, legMs }) => [
        id,
        Object.fromEntries(swims.flatMap((swim, i) => (legMs[i] ? [[swim, legMs[i]]] : []))),
      ])
    ),
  }
}
