/**
 * An event as the order sees it: who swims in each heat, about how long the heat takes, and any break after it.
 * `noBreak`: a suggested one was turned down.
 */
export type OrderEvent = { id: string; heats: { swimmers: string[]; swimMs: number }[]; breakMs?: number; noBreak?: boolean }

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

/** The events in an order that's the same however they're listed, so the same entries always get the same search. */
const listed = (events: readonly OrderEvent[]) => [...events].sort((a, b) => (a.id < b.id ? -1 : 1))

/**
 * Looks for an order in which nobody swims two in a row and nobody's swims are too close together, as
 * far as the entries allow: move one event at a time while that helps, from several starting orders.
 * Pauses often, for whoever can't wait for all of it at once.
 */
function* search(events: readonly OrderEvent[]): Generator<void, { ids: string[]; cost: number }> {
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
        yield
      }
      order = next
    }
    if (cost < bestCost - 1e-6) {
      best = order
      bestCost = cost
    }
  }
  return { ids: best.map((i) => events[i].id), cost: bestCost }
}

/** How far the events, as listed, are from everyone being rested. */
export function orderCost(events: readonly OrderEvent[]): number {
  return costOf(prepare(events), events.map((_, i) => i))
}

/** The most rested order of these events: theirs already, when nothing better is found. */
export function orderForRest(events: readonly OrderEvent[]): string[] {
  const searching = search(listed(events))
  let step = searching.next()
  while (!step.done) step = searching.next()
  return step.value.cost < orderCost(events) - 1e-6 ? step.value.ids : events.map((e) => e.id)
}

/** The same for the same entries, whatever order the events are in. */
export const orderKey = (events: readonly OrderEvent[]) => JSON.stringify(listed(events).map((e) => [e.id, e.breakMs ?? 0, e.heats]))

/** How long the search may hold up a page before letting it catch up. */
const SLICE_MS = 8
let lastBest: { key: string; cost: number } | null = null

/** Finds the `orderCost` of the most rested order a little at a time, so the page keeps up. Returns a way to stop. */
export function findBestOrderCost(events: readonly OrderEvent[], found: (cost: number) => void): () => void {
  const key = orderKey(events)
  const searching = search(listed(events))
  let timer: ReturnType<typeof setTimeout> | undefined
  function work() {
    if (lastBest?.key !== key) {
      const until = Date.now() + SLICE_MS
      let step = searching.next()
      while (!step.done && Date.now() < until) step = searching.next()
      if (!step.done) {
        timer = setTimeout(work, 0)
        return
      }
      lastBest = { key, cost: step.value.cost }
    }
    found(lastBest.cost)
  }
  timer = setTimeout(work, 0)
  return () => clearTimeout(timer)
}

/** Whether nothing more rested than the events as listed was found. */
export const orderOptimal = (events: readonly OrderEvent[], bestCost: number) => orderCost(events) <= bestCost + 1e-6

/** Anyone with less rest than this between two swims gets a break suggested. */
export const BREAK_REST_MINUTES = 3
/** Long enough to lift anyone's rest past that. */
export const BREAK_MINUTES = 5

/** A break after an event, and how many swimmers are short of rest without it. */
export type BreakSuggestion = { afterEventId: string; swimmers: number }

/**
 * Breaks that would leave nobody short of rest, the one that helps the most swimmers first. Each counts
 * before the next is looked for, so one break isn't suggested twice over. One turned down counts too, or
 * the next gap over would be suggested instead.
 */
export function suggestBreaks(events: readonly OrderEvent[]): BreakSuggestion[] {
  const plan = events.map((e) => ({ ...e, breakMs: e.noBreak ? BREAK_MINUTES * 60_000 : (e.breakMs ?? 0) }))
  const order = plan.map((_, i) => i)
  const suggestions: BreakSuggestion[] = []
  while (true) {
    // Who's short of rest across the gap after each event.
    const short = plan.map(() => new Set<string>())
    eachRest(prepare(plan), order, (swimmer, from, to, restMs) => {
      if (restMs >= BREAK_REST_MINUTES * 60_000) return
      for (let gap = from; gap < to; gap++) short[gap].add(swimmer)
    })
    const most = Math.max(0, ...short.map((s) => s.size))
    if (most === 0) return suggestions
    const gap = short.findIndex((s) => s.size === most)
    suggestions.push({ afterEventId: plan[gap].id, swimmers: most })
    plan[gap].breakMs += BREAK_MINUTES * 60_000
  }
}
