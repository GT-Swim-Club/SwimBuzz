/** Watches on one lane further apart than this are worth a second look. */
export const WATCH_SPREAD_MS = 300

/** A lane's official time: the middle of three watches, the average of two (cut to hundredths). */
export function officialTime(watchMs: readonly number[]): number | null {
  const sorted = [...watchMs].sort((a, b) => a - b)
  if (sorted.length === 0) return null
  if (sorted.length === 2) return Math.floor((sorted[0] + sorted[1]) / 20) * 10
  return sorted[Math.floor(sorted.length / 2)]
}

export function watchesDisagree(watchMs: readonly number[]): boolean {
  return watchMs.length > 1 && Math.max(...watchMs) - Math.min(...watchMs) > WATCH_SPREAD_MS
}

/** Where a race's splits are taken: each relay exchange, or every 50 of a longer swim. */
export function splitDistances(event: string, isRelay: boolean): number[] {
  const distance = parseInt(event, 10)
  if (!Number.isFinite(distance)) return []
  const every = isRelay ? distance / 4 : 50
  const out: number[] = []
  for (let d = every; d < distance; d += every) out.push(d)
  return out
}

/** Cumulative splits and the finish as one time per interval, or null unless they're all there, in order. */
export function splitIntervals(splitMs: readonly number[], finishMs: number | null, count: number): number[] | null {
  if (finishMs == null || count === 0 || splitMs.length !== count) return null
  const marks = [0, ...splitMs, finishMs]
  const intervals = marks.slice(1).map((mark, i) => mark - marks[i])
  return intervals.every((ms) => ms > 0) ? intervals : null
}
