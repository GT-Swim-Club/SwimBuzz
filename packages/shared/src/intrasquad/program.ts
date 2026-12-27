import type { IntrasquadEventItem, IntrasquadState } from "../intrasquad"
import { suggestBreaks, type BreakSuggestion } from "./order"
import { eventLanes, heatCount, orderInput, swumEvents, type LaneRow } from "./view"

export type ProgramEvent = {
  event: IntrasquadEventItem
  rows: LaneRow[]
  /** 0 for a relay still to be built. */
  heats: number
  /** A break that would help after it. */
  suggestion: BreakSuggestion | null
}

/** The meet's program: the events being swum, in order, with where breaks would help. */
export function programOf(state: IntrasquadState): ProgramEvent[] {
  const suggestions = new Map(suggestBreaks(orderInput(state)).map((s) => [s.afterEventId, s]))
  return swumEvents(state).map((event) => {
    const rows = eventLanes(state, event)
    return { event, rows, heats: heatCount(state, event, rows), suggestion: suggestions.get(event.id) ?? null }
  })
}

/** Every event's id once one has moved to another place in the program. */
export function movedEventIds(state: IntrasquadState, eventId: string, to: number): string[] {
  const program = swumEvents(state).map((e) => e.id)
  const others = state.events.map((e) => e.id).filter((id) => !program.includes(id))
  const moved = program.filter((id) => id !== eventId)
  moved.splice(to, 0, eventId)
  return [...moved, ...others]
}

/**
 * The events in another order. Breaks stay in their spots; a suggested one that was turned down stays so
 * while the same two events are around it.
 */
export function reorderEvents(events: readonly IntrasquadEventItem[], ids: readonly string[]): IntrasquadEventItem[] {
  const byId = new Map(events.map((e) => [e.id, e]))
  const nextOf = new Map(events.map((e, i) => [e.id, events[i + 1]?.id]))
  const moved = ids.flatMap((id) => byId.get(id) ?? [])
  return moved.map((event, i) => {
    const turnedDown = event.breakMinutes === 0 && nextOf.get(event.id) === moved[i + 1]?.id
    const breakMinutes = events[i]?.breakMinutes || (turnedDown ? 0 : null)
    return breakMinutes === (event.breakMinutes ?? null) ? event : { ...event, breakMinutes }
  })
}

/** Where a dragged row would land: `middles` are the rows' middles from the top down, `from` its own place. */
export function dropIndex(middles: readonly number[], from: number, y: number): number {
  const above = middles.findIndex((middle, i) => i < from && y < middle)
  if (above >= 0) return above
  let to = from
  for (let i = from + 1; i < middles.length && y > middles[i]; i++) to = i
  return to
}
