/** An event as the order sees it: who swims in each heat, about how long the heat takes, and any break after it. */
export type OrderEvent = { id: string; heats: { swimmers: string[]; swimMs: number }[]; breakMs?: number }

/** Between one heat's finish and the next one's start. */
const TURNOVER_MS = 30_000
/** Rest past this is plenty: the order fixes what's too close rather than stretching everyone's rest. */
const ENOUGH_REST_MS = 10 * 60_000
const BACK_TO_BACK_COST = 1_000_000
const RESTARTS = 10
/** Past this many events each start takes longer, so fewer are tried. */
const MANY_EVENTS = 35

type Swim = { event: number; startMs: number; endMs: number }

/** Each swimmer's swims as offsets into their events, for those in more than one, and every event's length. */
function prepare(events: readonly OrderEvent[]) {
  const swims = new Map<string, Swim[]>()
  const lengths = events.map(({ heats, breakMs = 0 }, event) => {
    let at = 0
    for (const heat of heats) {
      for (const id of new Set(heat.swimmers)) {
        swims.set(id, [...(swims.get(id) ?? []), { event, startMs: at, endMs: at + heat.swimMs }])
      }
      at += heat.swimMs + TURNOVER_MS
    }
    return at + breakMs
  })
  return { swims: [...swims].filter(([, list]) => list.length > 1), lengths }
}

type Prepared = ReturnType<typeof prepare>

/** Visit every pair of swims one after the other for the same swimmer: the rest between, and whether the events are too. */
function eachRest(
  { swims, lengths }: Prepared,
  order: readonly number[],
  visit: (swimmer: string, from: number, to: number, restMs: number, backToBack: boolean) => void
) {
  const position: number[] = []
  const starts: number[] = []
  let at = 0
  order.forEach((event, i) => {
    position[event] = i
    starts[event] = at
    at += lengths[event]
  })
  for (const [swimmer, list] of swims) {
    list.sort((a, b) => position[a.event] - position[b.event])
    for (let i = 1; i < list.length; i++) {
      const [from, to] = [list[i - 1], list[i]]
      const restMs = starts[to.event] + to.startMs - (starts[from.event] + from.endMs)
      visit(swimmer, from.event, to.event, restMs, position[to.event] - position[from.event] === 1)
    }
  }
}

/** Two in a row first, then short rests, the shortest counting by far the most. */
function costOf(prepared: Prepared, order: readonly number[]): number {
  let cost = 0
  eachRest(prepared, order, (_swimmer, _from, _to, restMs, backToBack) => {
    if (backToBack) cost += BACK_TO_BACK_COST
    if (restMs < ENOUGH_REST_MS) cost += ((ENOUGH_REST_MS - restMs) / 60_000) ** 3
  })
  return cost
}

/** Repeatable shuffles, so the same entries always make the same order. */
function shuffled(count: number, seed: number): number[] {
  let state = seed
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
  const order = Array.from({ length: count }, (_, i) => i)
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

/**
 * An order of events in which nobody swims two in a row and nobody's swims are too close together, as
 * far as the entries allow: move one event at a time while that helps, from several starting orders.
 */
export function orderForRest(events: readonly OrderEvent[]): string[] {
  const prepared = prepare(events)
  let best = events.map((_, i) => i)
  let bestCost = costOf(prepared, best)
  const restarts = events.length > MANY_EVENTS ? 3 : RESTARTS
  for (let start = 0; start < restarts && bestCost > 0; start++) {
    let order = start === 0 ? best : shuffled(events.length, start)
    let cost = costOf(prepared, order)
    for (let improved = true; improved && cost > 0; ) {
      improved = false
      let next = order
      for (let from = 0; from < order.length; from++) {
        for (let to = 0; to < order.length; to++) {
          if (from === to) continue
          const moved = [...order]
          const [event] = moved.splice(from, 1)
          moved.splice(to, 0, event)
          const swapped = [...order]
          ;[swapped[from], swapped[to]] = [swapped[to], swapped[from]]
          for (const candidate of from < to ? [moved, swapped] : [moved]) {
            const candidateCost = costOf(prepared, candidate)
            if (candidateCost < cost - 1e-6) {
              cost = candidateCost
              next = candidate
              improved = true
            }
          }
        }
      }
      order = next
    }
    if (cost < bestCost - 1e-6) {
      best = order
      bestCost = cost
    }
  }
  return best.map((i) => events[i].id)
}

/** Rest shorter than this is worth a break when enough swimmers have it at once. */
export const SHORT_REST_MINUTES = 5
const SHORT_REST_MS = SHORT_REST_MINUTES * 60_000
const SHORT_REST_SWIMMERS = 4
/** Long enough to lift anyone's rest past the short one. */
export const BREAK_MINUTES = 5
const MAX_BREAKS = 3

export type BreakSuggestion = { afterEventId: string; swimmers: number }

/**
 * Where a break would help the most: between two events that many swimmers have little rest across.
 * Each break counts before the next is looked for, so one break isn't suggested twice over.
 */
export function suggestBreaks(events: readonly OrderEvent[]): BreakSuggestion[] {
  const plan = events.map((e) => ({ ...e }))
  const order = plan.map((_, i) => i)
  const suggestions: BreakSuggestion[] = []
  while (suggestions.length < MAX_BREAKS) {
    // Who has a short rest across the gap after each event.
    const short = plan.map(() => new Set<string>())
    eachRest(prepare(plan), order, (swimmer, from, to, restMs) => {
      if (restMs >= SHORT_REST_MS) return
      for (let gap = from; gap < to; gap++) short[gap].add(swimmer)
    })
    const most = Math.max(0, ...short.map((s) => s.size))
    if (most < SHORT_REST_SWIMMERS) break
    const gap = short.findIndex((s) => s.size === most)
    suggestions.push({ afterEventId: plan[gap].id, swimmers: most })
    plan[gap].breakMs = (plan[gap].breakMs ?? 0) + BREAK_MINUTES * 60_000
  }
  return suggestions
}

/** Everyone with a short rest somewhere in the current order, breaks included: their least, in whole minutes, lowest first. */
export function shortRests(events: readonly OrderEvent[]): { swimmer: string; minutes: number }[] {
  const least = new Map<string, number>()
  eachRest(prepare(events), events.map((_, i) => i), (swimmer, _from, _to, restMs) => {
    least.set(swimmer, Math.min(least.get(swimmer) ?? Infinity, Math.max(0, Math.floor(restMs / 60_000))))
  })
  return [...least]
    .filter(([, minutes]) => minutes < SHORT_REST_MINUTES)
    .sort((a, b) => a[1] - b[1])
    .map(([swimmer, minutes]) => ({ swimmer, minutes }))
}
