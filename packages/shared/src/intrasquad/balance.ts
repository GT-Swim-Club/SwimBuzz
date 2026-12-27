import { formatPoints } from "../team-scores"
import type { Gender } from "./scoring"

export type BalanceSwimmer = {
  id: string
  gender: Gender
  /** Projected points; the same whichever team they swim for. */
  points: number
  eventIds: string[]
  team: 1 | 2 | null
  locked: boolean
}

/** A relay whose points depend on who's on each team. */
export type BalanceRelay = {
  swimmerIds: Set<string>
  /** Whose score it counts in; a mixed one ("X") only in the combined score. */
  gender: Gender | "X"
  /** Team one's lead over team two, in points and in how many relays they have. */
  lead: (teamOf: (id: string) => 1 | 2 | null) => { points: number; relays: number }
}

export type TeamChange = {
  /** Swimmers who change teams: one, or one from each. */
  ids: string[]
  /** Points between the teams afterwards. */
  gap: number
  /** The same for the women's and men's points; null with nobody of that gender. */
  women: number | null
  men: number | null
}

/** Head counts first, then points (women's, men's and combined alike), then entries per event, each worth more than all of the next. */
const COUNT_WEIGHT = 1_000_000_000
const POINT_WEIGHT = 100_000
/** While looking for even events, points only lean on the teams. */
const LOOSE_POINT_WEIGHT = 2
/** A relay only one team can make counts as ten points, which are uneven twice over: in a gender's and combined. */
const RELAY_WEIGHT = 20 * POINT_WEIGHT
/** An event with only one team in it, on top of how uneven it is. */
const ONE_SIDED = 20
const RESTARTS = 24
/** Relays make each start slower, so fewer are tried. */
const RELAY_RESTARTS = 8

/** Team one's lead in points: the women's, the men's, and in mixed relays. */
type PointLeads = Record<Gender | "X", number>

/** `events` has team one's lead in entries for each event, and how many entries there are. */
type Sums = { women: number; men: number; points: PointLeads; events: Map<string, { lead: number; entries: number }>; relays: { points: number; relays: number }[] }

const sign = (team: 1 | 2 | null) => (team === 1 ? 1 : team === 2 ? -1 : 0)
const combined = (points: PointLeads) => points.F + points.M + points.X
const uneven = (difference: number) => Math.max(0, Math.abs(difference) - 1)

function sumsOf(swimmers: BalanceSwimmer[], teams: Map<string, 1 | 2>, relays: BalanceRelay[]): Sums {
  const teamOf = (id: string) => teams.get(id) ?? null
  const sums: Sums = { women: 0, men: 0, points: { F: 0, M: 0, X: 0 }, events: new Map(), relays: relays.map((r) => r.lead(teamOf)) }
  for (const s of swimmers) {
    const by = sign(teams.get(s.id) ?? null)
    if (s.gender === "F") sums.women += by
    else sums.men += by
    sums.points[s.gender] += by * s.points
    for (const id of s.eventIds) {
      const event = sums.events.get(id) ?? { lead: 0, entries: 0 }
      sums.events.set(id, { lead: event.lead + by, entries: event.entries + Math.abs(by) })
    }
  }
  return sums
}

/** How uneven an event is: one far apart is worse than a few a little apart, and one with a single team in it worst. */
function eventCost(lead: number, entries: number): number {
  return lead * lead + (entries > 1 && Math.abs(lead) === entries ? ONE_SIDED : 0)
}

/** How uneven the teams are once `moved` switch sides, and team one's lead. Not worked out in full past `limit`. */
function costAfter(
  sums: Sums,
  teams: Map<string, 1 | 2>,
  moved: BalanceSwimmer[],
  relays: BalanceRelay[],
  limit = Infinity,
  pointWeight = POINT_WEIGHT
): { cost: number; points: PointLeads } {
  let { women, men } = sums
  const points = { ...sums.points }
  const shifts = new Map<string, number>()
  for (const s of moved) {
    const by = -2 * sign(teams.get(s.id) ?? null)
    if (s.gender === "F") women += by
    else men += by
    points[s.gender] += by * s.points
    for (const id of s.eventIds) shifts.set(id, (shifts.get(id) ?? 0) + by)
  }
  const heads = COUNT_WEIGHT * (uneven(women) + uneven(men) + uneven(women + men))
  if (heads >= limit) return { cost: heads, points }
  const teamOf = (id: string) => {
    const team = teams.get(id) ?? null
    return team && moved.some((s) => s.id === id) ? (team === 1 ? 2 : 1) : team
  }
  let relayGap = 0
  relays.forEach((relay, i) => {
    const lead = moved.some((s) => relay.swimmerIds.has(s.id)) ? relay.lead(teamOf) : sums.relays[i]
    points[relay.gender] += lead.points
    relayGap += Math.abs(lead.relays)
  })
  let entries = 0
  for (const [id, event] of sums.events) entries += eventCost(event.lead + (shifts.get(id) ?? 0), event.entries)
  const pointGap = Math.abs(points.F) + Math.abs(points.M) + Math.abs(combined(points))
  return { cost: heads + RELAY_WEIGHT * relayGap + pointWeight * pointGap + entries, points }
}

/** Every single move, and every trade between two swimmers of one gender. */
function* changes(swimmers: BalanceSwimmer[], teams: Map<string, 1 | 2>): Generator<BalanceSwimmer[]> {
  const free = swimmers.filter((s) => !s.locked)
  for (const s of free) yield [s]
  const one = free.filter((s) => teams.get(s.id) === 1)
  const two = free.filter((s) => teams.get(s.id) === 2)
  for (const a of one) for (const b of two) if (a.gender === b.gender) yield [a, b]
}

function flip(teams: Map<string, 1 | 2>, moved: BalanceSwimmer[]) {
  for (const s of moved) teams.set(s.id, teams.get(s.id) === 1 ? 2 : 1)
}

/** Repeatable shuffles, so the same entries always make the same teams. */
function randomFrom(seed: number) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

/** Make the best move or trade until none helps. Changes `teams`, and gives how uneven they end up. */
function improve(pool: BalanceSwimmer[], teams: Map<string, 1 | 2>, relays: BalanceRelay[], pointWeight: number): number {
  let sums = sumsOf(pool, teams, relays)
  let { cost } = costAfter(sums, teams, [], relays, Infinity, pointWeight)
  for (;;) {
    let found: BalanceSwimmer[] | null = null
    for (const moved of changes(pool, teams)) {
      const next = costAfter(sums, teams, moved, relays, cost, pointWeight).cost
      if (next < cost - 1e-3) {
        cost = next
        found = moved
      }
    }
    if (!found) return cost
    flip(teams, found)
    sums = sumsOf(pool, teams, relays)
  }
}

/**
 * Two teams with even women, men and swimmers whose projected points, relays too, are as close as can be found
 * among the women, the men and combined, so neither team is stronger in one, and of those, as many from each team in every event: deal swimmers out by points, even out the events, then
 * the points, and keep the best of several starts. Locked swimmers stay where they are.
 */
export function balanceTeams(swimmers: BalanceSwimmer[], relays: BalanceRelay[] = []): Map<string, 1 | 2> {
  const pool = swimmers.map((s) => ({ ...s, locked: s.locked && s.team != null }))
  let best = new Map<string, 1 | 2>()
  let bestCost = Infinity
  for (let start = 0; start < (relays.length > 0 ? RELAY_RESTARTS : RESTARTS); start++) {
    const random = randomFrom(start + 1)
    const teams = new Map<string, 1 | 2>()
    for (const s of pool) if (s.locked) teams.set(s.id, s.team!)
    let side: 1 | 2 = 1
    for (const gender of ["F", "M"] as const) {
      const order = pool
        .filter((s) => s.gender === gender && !s.locked)
        .map((s) => ({ s, rank: start === 0 ? -s.points : random() }))
        .sort((a, b) => a.rank - b.rank || a.s.id.localeCompare(b.s.id))
      for (const { s } of order) {
        teams.set(s.id, side)
        side = side === 1 ? 2 : 1
      }
    }
    improve(pool, teams, relays, LOOSE_POINT_WEIGHT)
    const cost = improve(pool, teams, relays, POINT_WEIGHT)
    if (cost < bestCost) {
      bestCost = cost
      best = teams
    }
  }
  return best
}

/** Points apart that are as good as even, without looking for better teams. */
const CLOSE_POINTS = 2

/** Whether balancing would leave the teams no better: everyone's on one, and nothing evens them further. */
export function teamsBalanced(swimmers: BalanceSwimmer[], relays: BalanceRelay[] = []): boolean {
  if (swimmers.some((s) => s.team == null)) return false
  const teams = new Map(swimmers.map((s) => [s.id, s.team!]))
  const sums = sumsOf(swimmers, teams, relays)
  const now = costAfter(sums, teams, [], relays)
  for (const moved of changes(swimmers, teams)) {
    if (costAfter(sums, teams, moved, relays, now.cost).cost < now.cost - 1e-3) return false
  }
  const close = [now.points.F, now.points.M, combined(now.points)].every((lead) => Math.abs(lead) <= CLOSE_POINTS)
  if (now.cost < COUNT_WEIGHT && close) return true
  // No one change helps, but several might: only balancing them tells.
  const best = balanceTeams(swimmers, relays)
  return costAfter(sumsOf(swimmers, best, relays), best, [], relays).cost >= now.cost - 1e-3
}

/** The few single moves or trades that even the current teams most, best first; none when nothing helps. */
export function suggestChanges(swimmers: BalanceSwimmer[], relays: BalanceRelay[] = [], count = 3): TeamChange[] {
  const placed = swimmers.filter((s) => s.team != null)
  const teams = new Map(placed.map((s) => [s.id, s.team!]))
  const sums = sumsOf(placed, teams, relays)
  const now = costAfter(sums, teams, [], relays).cost
  // A trade that only evens entries per event isn't worth moving anyone for.
  const worthwhile = now - POINT_WEIGHT / 2
  const round = (lead: number) => Math.round(Math.abs(lead) * 100) / 100
  const gapOf = (points: PointLeads, gender: Gender) => (placed.some((s) => s.gender === gender) ? round(points[gender]) : null)
  return [...changes(placed, teams)]
    .map((moved) => ({ moved, ...costAfter(sums, teams, moved, relays, worthwhile) }))
    .filter((c) => c.cost < worthwhile)
    .sort((a, b) => a.cost - b.cost)
    .slice(0, count)
    .map(({ moved, points }) => ({ ids: moved.map((s) => s.id), gap: round(combined(points)), women: gapOf(points, "F"), men: gapOf(points, "M") }))
}

/** How even a change leaves the points, in words. */
export function pointsApart({ gap, women, men }: TeamChange): string {
  if (!gap && !women && !men) return "Even points"
  if (women == null || men == null) return `${formatPoints(gap)} points apart`
  return `Points apart: ${formatPoints(women)} women, ${formatPoints(men)} men, ${formatPoints(gap)} total`
}
