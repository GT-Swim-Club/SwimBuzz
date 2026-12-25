/** The lanes in use from their center out: 4, 5, 3, 6… of 1–8, or 5, 6, 4, 7 of 4–7. */
export function lanesFromCenter(lanes: readonly number[]): number[] {
  const middle = Math.ceil(lanes.length / 2) - 1
  const order = lanes.slice(middle, middle + 1)
  for (let step = 1; order.length < lanes.length; step++) {
    for (const i of [middle + step, middle - step]) if (i in lanes) order.push(lanes[i])
  }
  return order
}

/**
 * The lanes a team swims in: odd for team 1, even for team 2. Lanes that don't split evenly that
 * way (3, 5 and 7) alternate instead, so neither team is short.
 */
export function teamLanes(lanes: readonly number[], team: number): number[] {
  const odd = lanes.filter((lane) => lane % 2 === 1).length
  const byParity = Math.abs(odd - (lanes.length - odd)) <= 1
  return lanes.filter((lane, i) => (byParity ? lane % 2 === 1 : i % 2 === 0) === (team === 1))
}

export type Seed = { key: string; team: number | null; seedMs: number }
export type Seeded = { key: string; heat: number; lane: number }

/** Fewest swimmers left alone in the slowest heat, when the heat after it can spare some. */
const MIN_HEAT = 3

/** Swimmers per heat, slowest heat first: full heats, with the short one first. */
export function heatSizes(count: number, lanes: number): number[] {
  if (count <= 0) return []
  const sizes = Array<number>(Math.ceil(count / lanes)).fill(lanes)
  sizes[0] = count - lanes * (sizes.length - 1)
  if (sizes.length > 1 && sizes[0] < MIN_HEAT && lanes >= MIN_HEAT * 2) {
    sizes[1] -= MIN_HEAT - sizes[0]
    sizes[0] = MIN_HEAT
  }
  return sizes
}

/**
 * A timed final's heats, slowest first. Like a dual meet, team 1 swims the odd lanes and team 2 the
 * even ones, each from the center out; a team without enough swimmers gives up its lanes rather
 * than adding a heat. Until everyone has a team, lanes go by time alone.
 */
export function seedHeats(entries: Seed[], lanes: readonly number[]): Seeded[] {
  const center = lanesFromCenter(lanes)
  const byTeam = entries.every((e) => e.team === 1 || e.team === 2)
  const sides = [1, 2].map((team) => new Set(teamLanes(lanes, team)))
  const own = (team: number | null) => center.filter((lane) => sides[team === 1 ? 0 : 1].has(lane))
  let left = [...entries].sort((a, b) => a.seedMs - b.seedMs || a.key.localeCompare(b.key))
  const sizes = heatSizes(left.length, lanes.length)
  const out: Seeded[] = []

  for (let heat = sizes.length; heat >= 1; heat--) {
    const size = sizes[heat - 1]
    if (!byTeam) {
      left.slice(0, size).forEach((entry, i) => out.push({ key: entry.key, heat, lane: center[i] }))
      left = left.slice(size)
      continue
    }
    const free = new Set(center)
    const placed = new Set<string>()
    const place = (entry: Seed, lane: number | undefined) => {
      if (lane == null) return
      free.delete(lane)
      placed.add(entry.key)
      out.push({ key: entry.key, heat, lane })
    }
    for (const entry of left) {
      if (placed.size === size) break
      place(entry, own(entry.team).find((lane) => free.has(lane)))
    }
    for (const entry of left) {
      if (placed.size === size) break
      if (!placed.has(entry.key)) place(entry, center.find((lane) => free.has(lane)))
    }
    left = left.filter((entry) => !placed.has(entry.key))
  }
  return out.sort((a, b) => a.heat - b.heat || a.lane - b.lane)
}
