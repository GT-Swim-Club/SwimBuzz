import {
  compareIntrasquadEvents,
  intrasquadEventChoices,
  intrasquadEventName,
  isIntrasquadRelay,
  type IntrasquadEventItem,
  type IntrasquadEventPick,
  type IntrasquadState,
} from "../intrasquad"
import { IntrasquadError } from "./error"
import type { EventGender, Gender } from "./scoring"

export type EventChange = { add: IntrasquadEventPick[]; remove: IntrasquadEventPick[] }

/** How an event can be offered. A women's event always comes with a men's. */
export const EVENT_COLUMNS = [
  { label: "Mixed", genders: ["X"] },
  { label: "Women & Men", genders: ["F", "M"] },
] as const satisfies readonly { label: string; genders: readonly EventGender[] }[]

const same = (a: IntrasquadEventPick) => (b: IntrasquadEventPick) => a.event === b.event && a.gender === b.gender

/** One swim per swimmer and individual event, so it's mixed or women's and men's. A mixed relay is its own event. */
const clash = (a: IntrasquadEventPick) => (b: IntrasquadEventPick) =>
  a.event === b.event && a.gender !== b.gender && !isIntrasquadRelay(a.event) && (a.gender === "X" || b.gender === "X")

/** Every event the meet can offer, individual and relay, with any it already has from another pool. */
export function eventNames(state: IntrasquadState): { individual: string[]; relay: string[] } {
  const names = [...new Set([...intrasquadEventChoices(state.course), ...state.events.map((e) => e.event)])].sort((a, b) =>
    compareIntrasquadEvents({ event: a }, { event: b })
  )
  return { individual: names.filter((name) => !isIntrasquadRelay(name)), relay: names.filter(isIntrasquadRelay) }
}

const picksOf = (names: readonly string[], genders: readonly EventGender[]): IntrasquadEventPick[] =>
  names.flatMap((event) => genders.map((gender) => ({ event, gender })))

/** Check on every one of these events, as mixed or as women's and men's. They take the place of any they can't sit beside. */
export function fillEvents(state: IntrasquadState, names: readonly string[], genders: readonly EventGender[]): EventChange {
  const add = picksOf(names, genders).filter((pick) => !state.events.some(same(pick)))
  const remove = state.events.filter((e) => add.some(clash(e))).map(({ event, gender }) => ({ event, gender }))
  return { add, remove }
}

/** Check events on, or off when they all are. One with only its women's or men's left isn't: the other comes back. */
export function toggleEvents(state: IntrasquadState, names: readonly string[], genders: readonly EventGender[]): EventChange {
  const change = fillEvents(state, names, genders)
  return change.add.length > 0 ? change : { add: [], remove: picksOf(names, genders) }
}

/** "Mixed 50 Free", "Women & Men 50 Free" for the pair, or "22 events". */
export function eventPicksName(picks: readonly IntrasquadEventPick[]): string {
  const [first, second] = picks
  if (picks.length === 1) return intrasquadEventName(first)
  return picks.length === 2 && first.event === second.event && first.gender !== "X" && second.gender !== "X"
    ? `Women & Men ${first.event}`
    : `${picks.length} events`
}

/**
 * What a change comes to: the events it takes out and puts in, all of them in order (a new event goes
 * where the one it replaces was), and where a swimmer's sign-up goes. What's already so is left alone.
 */
export function planEvents(state: IntrasquadState, change: EventChange) {
  const removed = state.events.filter((e) => change.remove.some(same(e)))
  const kept = state.events.filter((e) => !removed.includes(e))
  const added: IntrasquadEventPick[] = []
  for (const pick of change.add) {
    const taken = [...kept, ...added]
    if (taken.some(same(pick))) continue
    if (taken.some(clash(pick))) throw new IntrasquadError(`${pick.event} is already in this meet`)
    added.push({ event: pick.event, gender: pick.gender })
  }
  const order = new Set<IntrasquadEventItem | IntrasquadEventPick>()
  for (const event of state.events) {
    if (!removed.includes(event)) order.add(event)
    else for (const pick of added) if (pick.event === event.event) order.add(pick)
  }
  for (const pick of added) order.add(pick)
  /** An individual event going from mixed to women's and men's, or back, keeps its sign-ups. Null when they're dropped. */
  const movesTo = (from: IntrasquadEventPick, gender: Gender) =>
    isIntrasquadRelay(from.event)
      ? null
      : (added.find((pick) => pick.event === from.event && (pick.gender === "X" || pick.gender === gender)) ?? null)
  return { removed, added, order: [...order], movesTo }
}

/** What to ask before taking events with sign-ups out: "Remove Women 50 Free and 12 entries?". */
export function removeEventsQuestion(state: IntrasquadState, change: EventChange): string {
  const count = entriesDropped(state, change)
  return `Remove ${eventPicksName(change.remove)}${count > 0 ? ` and ${count} ${count === 1 ? "entry" : "entries"}` : ""}?`
}

/** How many sign-ups a change would drop. */
export function entriesDropped(state: IntrasquadState, change: EventChange): number {
  const { removed, movesTo } = planEvents(state, change)
  return state.swimmers.reduce(
    (count, s) => count + removed.filter((e) => s.entries.some((x) => x.eventId === e.id) && !movesTo(e, s.gender)).length,
    0
  )
}
