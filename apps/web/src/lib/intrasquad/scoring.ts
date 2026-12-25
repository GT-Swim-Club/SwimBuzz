import type { ScoringTable } from "@swimbuzz/shared"

export type Gender = "F" | "M"
export type EventGender = Gender | "X"

export type ScoredRow = { key: string; ms: number; team: number | null; gender: Gender | null }
export type Placed = { place: number; points: number }

/** Places by time, ties sharing a place and the average of the points they span. */
export function placeRows(rows: readonly { key: string; ms: number }[], values: readonly number[]): Map<string, Placed> {
  const sorted = [...rows].sort((a, b) => a.ms - b.ms)
  const out = new Map<string, Placed>()
  for (let i = 0; i < sorted.length; ) {
    let end = i + 1
    while (end < sorted.length && sorted[end].ms === sorted[i].ms) end++
    let total = 0
    for (let p = i; p < end; p++) total += values[p] ?? 0
    const points = Math.round((total / (end - i)) * 100) / 100
    for (let p = i; p < end; p++) out.set(sorted[p].key, { place: i + 1, points })
    i = end
  }
  return out
}

export type ScoringEvent = { gender: EventGender; isRelay: boolean; rows: ScoredRow[] }

/** One event's places and points: a mixed individual event splits by gender when the meet scores that way. */
export function scoreEvent(event: ScoringEvent, table: ScoringTable, byGender: boolean): Map<string, Placed> {
  const values = event.isRelay ? table.relay : table.individual
  if (event.isRelay || event.gender !== "X" || !byGender) return placeRows(event.rows, values)
  return new Map(
    (["F", "M"] as const).flatMap((g) => [...placeRows(event.rows.filter((r) => r.gender === g), values)])
  )
}

export type TeamTotals = { women: [number, number]; men: [number, number]; combined: [number, number] }

/** Both teams' points. A mixed relay, or a mixed event scored together, counts only in the combined score. */
export function teamTotals(events: readonly ScoringEvent[], table: ScoringTable, byGender: boolean): TeamTotals {
  const totals: TeamTotals = { women: [0, 0], men: [0, 0], combined: [0, 0] }
  for (const event of events) {
    const placed = scoreEvent(event, table, byGender)
    for (const row of event.rows) {
      const points = placed.get(row.key)?.points ?? 0
      if (row.team !== 1 && row.team !== 2) continue
      const side = row.team - 1
      totals.combined[side] += points
      const gender = event.gender !== "X" ? event.gender : !event.isRelay && byGender ? row.gender : null
      if (gender) totals[gender === "F" ? "women" : "men"][side] += points
    }
  }
  const round = ([a, b]: [number, number]): [number, number] => [Math.round(a * 100) / 100, Math.round(b * 100) / 100]
  return { women: round(totals.women), men: round(totals.men), combined: round(totals.combined) }
}
