import { formatTime } from "./format"

/** A relay lineup being put together: leg times, alternates and swaps. The web builder and the phone app share it. */

export const RELAY_LETTERS = ["A", "B", "C", "D"] as const

export type Leg = {
  leg?: string
  name: string
  event: string
  /** null = no time on record (NT) until the coach enters one. */
  timeMs: number | null
  athleteId: string
  gender?: "M" | "F"
  sourceDate?: string | null
  outsideWindow?: boolean
  /** Coach-entered time rather than a swim on record. */
  custom?: boolean
  /** Timed from a relay split (legs 2–4 only) rather than a flat-start swim. */
  relaySplit?: boolean
  /** The time is from an unofficial meet (intrasquad): shown "*22.31". */
  unofficial?: boolean
  /** What the swimmer said they'd go when they signed up for an intrasquad. */
  signup?: boolean
}

export type RelayTeam = {
  letter: string
  /** null while any leg is NT. */
  totalMs: number | null
  legs: Leg[]
}

type StrokeTime = {
  timeMs: number
  event: string
  sourceDate?: string | null
  outsideWindow?: boolean
  custom?: boolean
  relaySplit?: boolean
  unofficial?: boolean
  signup?: boolean
}

export type StrokeTimes = Record<
  string,
  {
    name: string
    gender?: "M" | "F"
    /** Flat-start (and custom) times — usable on any leg. */
    times: Record<string, StrokeTime>
    /** Relay splits faster than the flat-start time — usable on legs 2–4 only. */
    splitTimes?: Record<string, StrokeTime>
  }
>

export type RelayResult = {
  relay: string
  course: string
  teams: RelayTeam[]
  alternates?: Leg[]
  strokeTimes?: StrokeTimes
}

/** A lineup to keep (published, draft, or the coach's edits), re-timed from times on record. */
export type LineupTeam = {
  letter: string
  legs: { athleteId: string; name: string; timeMs?: number | null; custom?: boolean }[]
}

export function normalizeResult(data: {
  relay: string
  course: string
  teams?: RelayTeam[]
  totalMs?: number
  legs?: Leg[]
  alternates?: Leg[]
  strokeTimes?: StrokeTimes
}): RelayResult {
  const teams =
    Array.isArray(data.teams) && data.teams.length > 0
      ? data.teams
      : data.legs
        ? [{ letter: "A", totalMs: data.totalMs ?? 0, legs: data.legs }]
        : []
  const result: RelayResult = { relay: data.relay, course: data.course, teams, strokeTimes: data.strokeTimes }
  // Keep every unused swimmer as an alternate; how many are shown is a display setting.
  return {
    ...result,
    alternates: data.strokeTimes
      ? rebuildAlternates(result, teams)
      : data.alternates
        ? rankAlternates(data.alternates)
        : data.alternates,
  }
}

// --- Legs ----------------------------------------------------------------------------------

const MEDLEY_SLOT_STROKES = ["back", "breast", "fly", "free"] as const

export function isMedleyRelay(relay: string): boolean {
  return /\bmedley\b/i.test(relay)
}

export function slotStroke(index: number): string {
  return MEDLEY_SLOT_STROKES[index] ?? "free"
}

/** strokeTimes key for a relay slot: the medley stroke, or "free". */
export function legStroke(relay: string, index: number): string {
  return isMedleyRelay(relay) ? slotStroke(index) : "free"
}

function capitalize(value: string): string {
  return `${value.charAt(0).toUpperCase()}${value.slice(1)}`
}

/** Individual event swum on a relay leg: "200 Medley Relay" leg 2 → "50 Breast". */
export function legEventName(relay: string, index: number): string {
  return `${parseInt(relay, 10) / 4} ${capitalize(legStroke(relay, index))}`
}

/** Alternate groups for a medley relay: "50 Back", "50 Breast", … */
export function medleyStrokeGroups(relay: string): { stroke: string; label: string }[] {
  const dist = parseInt(relay, 10) / 4
  return MEDLEY_SLOT_STROKES.map((stroke) => ({ stroke, label: `${dist} ${capitalize(stroke)}` }))
}

export function formatLegTime(timeMs: number | null): string {
  return timeMs == null ? "NT" : formatTime(timeMs)
}

/**
 * A swimmer's time on relay leg `index` (0-based) for `stroke`. A relay split only counts after
 * the lead-off — leg 1 is a flat start — and a coach's custom time wins everywhere.
 */
export function slotTime(
  data: StrokeTimes[string] | undefined,
  stroke: string,
  index: number
): StrokeTime | undefined {
  const flat = data?.times[stroke]
  if (flat?.custom || index === 0) return flat
  return data?.splitTimes?.[stroke] ?? flat
}

/** Rebuilt alternates drop swimmers with no time on record; keep the ones already benched or just displaced. */
function keepUntimedAlternates(rebuilt: Leg[], previous: Leg[], usedIds: Set<string>): Leg[] {
  const seen = new Set(rebuilt.map((alt) => alt.athleteId))
  const kept = previous.filter((alt) => {
    if (usedIds.has(alt.athleteId) || seen.has(alt.athleteId)) return false
    seen.add(alt.athleteId)
    return true
  })
  return [...rebuilt, ...kept]
}

/** Every unused swimmer for each medley stroke, timed first and NT (no time on record) after. */
function rebuildMedleyAlternates(result: RelayResult, usedIds: Set<string>): Leg[] {
  const strokeTimes = result.strokeTimes ?? {}
  return MEDLEY_SLOT_STROKES.flatMap((_, index) =>
    Object.entries(strokeTimes)
      .filter(([id]) => !usedIds.has(id))
      .map(([id, data]) => legFor(result, { athleteId: id, name: data.name, gender: data.gender }, index))
  )
}

/** Every unused swimmer (their legs 2–4 time), timed first and NT after. */
function rebuildFreeAlternates(result: RelayResult, usedIds: Set<string>): Leg[] {
  return Object.entries(result.strokeTimes ?? {})
    .filter(([id]) => !usedIds.has(id))
    .map(([id, data]) => legFor(result, { athleteId: id, name: data.name, gender: data.gender }, 1))
}

export function rebuildAlternates(result: RelayResult, teams: RelayTeam[]): Leg[] {
  const usedIds = new Set(teams.flatMap((team) => team.legs.map((leg) => leg.athleteId)))
  return rankAlternates(
    isMedleyRelay(result.relay) ? rebuildMedleyAlternates(result, usedIds) : rebuildFreeAlternates(result, usedIds)
  )
}

/**
 * Lets pool swimmers with no time on record be alternates too (shown as NT), so they can swap
 * onto any leg. Rebuilds the alternates to include them.
 */
export function withPoolAthletes(result: RelayResult, pool: LegAthlete[]): RelayResult {
  const strokeTimes = { ...result.strokeTimes }
  for (const person of pool) {
    if (!strokeTimes[person.athleteId]) {
      strokeTimes[person.athleteId] = { name: person.name, gender: person.gender, times: {} }
    }
  }
  const next = { ...result, strokeTimes }
  return { ...next, alternates: rebuildAlternates(next, next.teams) }
}

/** The lineup currently on screen, as teams to keep across a rebuild. */
export function lineupTeamsOf(result: RelayResult): LineupTeam[] {
  return result.teams.map((team) => ({
    letter: team.letter,
    legs: team.legs.map((leg) => ({
      athleteId: leg.athleteId,
      name: leg.name,
      timeMs: leg.timeMs,
      custom: leg.custom,
    })),
  }))
}

/** Who swims which leg (plus custom times) — what "changed since it was loaded" compares. */
export function lineupKey(teams: LineupTeam[]): string {
  return teams
    .map((team) =>
      `${team.letter}:` +
      team.legs.map((leg) => (leg.custom ? `${leg.athleteId}@${leg.timeMs}` : leg.athleteId)).join(",")
    )
    .join("|")
}

/** Swap the optimal teams for a fixed lineup, timing each leg from times on record. */
export function applyLineupTeams(
  base: RelayResult,
  lineup: LineupTeam[],
  genders: Map<string, "M" | "F" | undefined>
): RelayResult {
  let next: RelayResult = {
    ...base,
    teams: lineup.map((team) => ({
      letter: team.letter,
      totalMs: null,
      legs: team.legs.map((leg, i) =>
        legFor(base, { athleteId: leg.athleteId, name: leg.name, gender: genders.get(leg.athleteId) }, i)
      ),
    })),
  }
  for (const team of lineup) {
    team.legs.forEach((leg, i) => {
      if (leg.custom && leg.timeMs != null) next = setLegTime(next, team.letter, i, leg.timeMs)
    })
  }
  const teams = retotalTeams(next.teams)
  return { ...next, teams, alternates: rebuildAlternates(next, teams) }
}

/** Alternates shown until "Show more" reveals them all — per stroke for medley. */
export const ALTERNATES_SHOWN = { medley: 2, free: 8 }

export type AlternateGroup = { key: string; rows: { alt: Leg; index: number }[]; hidden: number }

/**
 * Alternates grouped for display — one group per medley stroke, or a single free group — each cut
 * to `limitFor(key)` rows (indexes point into `alternates`, already ranked by stroke then time).
 * Mixed relays alternate men and women so a limit of 2 is one of each.
 */
export function alternateGroups(
  alternates: Leg[],
  medley: boolean,
  mixed: boolean,
  limitFor: (key: string) => number
): AlternateGroup[] {
  const rows = alternates.map((alt, index) => ({ alt, index }))
  const groups = medley
    ? MEDLEY_SLOT_STROKES.map((stroke) => ({
        key: stroke as string,
        rows: rows.filter(({ alt }) => alternateStroke(alt) === stroke),
      }))
    : [{ key: "free", rows }]
  return groups.map(({ key, rows: group }) => {
    let ordered = group
    if (mixed) {
      const men = group.filter(({ alt }) => alt.gender === "M")
      const women = group.filter(({ alt }) => alt.gender !== "M")
      ordered = []
      for (let i = 0; i < Math.max(men.length, women.length); i++) {
        if (men[i]) ordered.push(men[i])
        if (women[i]) ordered.push(women[i])
      }
    }
    const limit = limitFor(key)
    return { key, rows: ordered.slice(0, limit), hidden: Math.max(0, ordered.length - limit) }
  })
}

export type RowLoc =
  | { list: "team"; letter: string; index: number }
  | { list: "alt"; index: number }

export function locKey(loc: RowLoc): string {
  return loc.list === "team" ? `team:${loc.letter}:${loc.index}` : `alt:${loc.index}`
}

function sameLoc(a: RowLoc, b: RowLoc): boolean {
  if (a.list !== b.list) return false
  if (a.list === "alt" && b.list === "alt") return a.index === b.index
  return a.list === "team" && b.list === "team" && a.letter === b.letter && a.index === b.index
}

export function retotalTeams(teams: RelayTeam[]): RelayTeam[] {
  return teams.map((team) => ({
    ...team,
    totalMs: team.legs.every((leg) => leg.timeMs != null)
      ? team.legs.reduce((sum, leg) => sum + (leg.timeMs ?? 0), 0)
      : null,
  }))
}

/** Medley stroke an alternate row belongs to ("back", …), or null for free relays. */
export function alternateStroke(row: Leg): string | null {
  const fromLeg = row.leg?.toLowerCase()
  if (fromLeg && (MEDLEY_SLOT_STROKES as readonly string[]).includes(fromLeg)) return fromLeg
  const event = row.event.toLowerCase()
  return MEDLEY_SLOT_STROKES.find((stroke) => event.includes(stroke)) ?? null
}

function rankAlternates(alts: Leg[]): Leg[] {
  const strokeIndex = (row: Leg) => {
    const stroke = alternateStroke(row)
    return stroke ? MEDLEY_SLOT_STROKES.indexOf(stroke as (typeof MEDLEY_SLOT_STROKES)[number]) : 99
  }
  return [...alts].sort((a, b) => {
    const strokeDiff = strokeIndex(a) - strokeIndex(b)
    if (strokeDiff !== 0) return strokeDiff
    return (a.timeMs ?? Infinity) - (b.timeMs ?? Infinity) || 0
  })
}

function legAt(result: RelayResult, loc: RowLoc): Leg | null {
  if (loc.list === "alt") return result.alternates?.[loc.index] ?? null
  return result.teams.find((team) => team.letter === loc.letter)?.legs[loc.index] ?? null
}

function athleteIdAt(result: RelayResult, loc: RowLoc): string | null {
  return legAt(result, loc)?.athleteId ?? null
}

function hasValidMixedComposition(legs: Leg[]): boolean {
  if (legs.length !== 4) return false
  const men = legs.filter((leg) => leg.gender === "M").length
  const women = legs.filter((leg) => leg.gender === "F").length
  return men === 2 && women === 2
}

function preservesMixedComposition(result: RelayResult, from: RowLoc, to: RowLoc): boolean {
  if (to.list === "alt") return false
  if (from.list === "team" && from.letter === to.letter) return true
  const incoming = legAt(result, from)
  const targetTeam = result.teams.find((team) => team.letter === to.letter)
  if (!incoming || !targetTeam || to.index < 0 || to.index >= targetTeam.legs.length) return false
  const targetLegs = [...targetTeam.legs]
  const outgoing = targetLegs[to.index]
  targetLegs[to.index] = incoming
  if (!hasValidMixedComposition(targetLegs)) return false
  if (from.list !== "team") return true
  const sourceTeam = result.teams.find((team) => team.letter === from.letter)
  if (!sourceTeam || from.index < 0 || from.index >= sourceTeam.legs.length) return false
  const sourceLegs = [...sourceTeam.legs]
  sourceLegs[from.index] = outgoing
  return hasValidMixedComposition(sourceLegs)
}

export function canDropOnSlot(result: RelayResult, from: RowLoc, to: RowLoc, mixed = false): boolean {
  // Dropping a relay swimmer on an alternate is the same swap as the reverse drag.
  if (to.list === "alt") return from.list === "team" && canDropOnSlot(result, to, from, mixed)
  if (sameLoc(from, to)) return false
  if (mixed && !preservesMixedComposition(result, from, to)) return false
  // A swimmer without a time for the slot can still take it — their leg just reads NT.
  if (!athleteIdAt(result, from)) return false
  if (from.list === "team" && !athleteIdAt(result, to)) return false
  return true
}

export function moveRelayRow(result: RelayResult, from: RowLoc, to: RowLoc, mixed = false): RelayResult {
  if (sameLoc(from, to)) return result
  if (from.list === "alt" && to.list === "alt") return result
  if (to.list === "alt") return moveRelayRow(result, to, from, mixed)
  if (mixed && !preservesMixedComposition(result, from, to)) return result

  const teams = result.teams.map((team) => ({ ...team, legs: [...team.legs] }))
  const alts = [...(result.alternates ?? [])]
  const listFor = (loc: RowLoc): Leg[] => {
    if (loc.list === "alt") return alts
    return teams.find((team) => team.letter === loc.letter)?.legs ?? []
  }

  const fromList = listFor(from)
  const toList = listFor(to)
  if (from.index < 0 || from.index >= fromList.length) return result
  if (to.index < 0 || to.index >= toList.length) return result

  const strokeTimes = result.strokeTimes
  const medley = isMedleyRelay(result.relay) && strokeTimes

  if (medley) {
    const incoming = legFor(result, fromList[from.index], to.index)
    let displaced: Leg
    if (from.list === "team") {
      displaced = legFor(result, toList[to.index], from.index)
      toList[to.index] = incoming
      fromList[from.index] = displaced
    } else {
      displaced = toList[to.index]
      toList[to.index] = incoming
    }
    const usedIds = new Set(
      teams.flatMap((team) => team.legs.map((leg) => leg.athleteId))
    )
    return {
      ...result,
      teams: retotalTeams(teams),
      alternates: rankAlternates(keepUntimedAlternates(rebuildMedleyAlternates(result, usedIds), [...alts, displaced], usedIds)),
    }
  }

  const swapped = fromList[from.index]
  fromList[from.index] = toList[to.index]
  toList[to.index] = swapped

  if (strokeTimes) {
    // Moving onto or off the lead-off leg swaps a relay split for a flat-start time.
    const retimed = teams.map((team) => ({
      ...team,
      legs: team.legs.map((leg, i) => legFor(result, leg, i)),
    }))
    return {
      ...result,
      teams: retotalTeams(retimed),
      alternates: rankAlternates(alts.map((alt) => legFor(result, alt, 1))),
    }
  }

  return {
    ...result,
    teams: retotalTeams(teams),
    alternates: rankAlternates(alts),
  }
}

export type LegAthlete = Pick<Leg, "athleteId" | "name" | "gender">

/** A leg for this athlete in this slot, using their time on record (or custom time), else NT. */
export function legFor(result: RelayResult, person: LegAthlete, index: number): Leg {
  const stroke = legStroke(result.relay, index)
  const data = result.strokeTimes?.[person.athleteId]
  const time = slotTime(data, stroke, index)
  return {
    athleteId: person.athleteId,
    name: person.name || data?.name || "Unknown",
    gender: person.gender ?? data?.gender,
    event: time?.event ?? legEventName(result.relay, index),
    timeMs: time?.timeMs ?? null,
    sourceDate: time?.sourceDate ?? null,
    outsideWindow: time?.outsideWindow ?? false,
    custom: time?.custom ?? false,
    relaySplit: time?.relaySplit ?? false,
    unofficial: time?.unofficial ?? false,
    signup: time?.signup ?? false,
    ...(isMedleyRelay(result.relay) ? { leg: stroke } : {}),
  }
}

/**
 * Puts `person` on a relay leg. If they already swim another leg the two swap;
 * otherwise the swimmer being replaced moves to the alternates.
 */
export function replaceLeg(result: RelayResult, letter: string, index: number, person: LegAthlete): RelayResult {
  const teams = result.teams.map((team) => ({ ...team, legs: [...team.legs] }))
  const team = teams.find((t) => t.letter === letter)
  const outgoing = team?.legs[index]
  if (!team || !outgoing || outgoing.athleteId === person.athleteId) return result

  let swapFrom: { legs: Leg[]; index: number } | null = null
  for (const t of teams) {
    const i = t.legs.findIndex((leg) => leg.athleteId === person.athleteId)
    if (i >= 0) swapFrom = { legs: t.legs, index: i }
  }

  team.legs[index] = legFor(result, person, index)
  let alternates = result.alternates ?? []
  if (swapFrom) {
    swapFrom.legs[swapFrom.index] = legFor(result, outgoing, swapFrom.index)
  } else {
    // Free alternates show their legs 2–4 time, so a benched lead-off may switch to a relay split.
    const benched = result.strokeTimes && !isMedleyRelay(result.relay) ? legFor(result, outgoing, 1) : outgoing
    alternates = rankAlternates([
      ...alternates.filter((alt) => alt.athleteId !== person.athleteId),
      benched,
    ])
  }
  return { ...result, teams: retotalTeams(teams), alternates }
}

/** Sets a coach-entered time on a relay leg; remembered for this athlete and stroke. */
export function setLegTime(result: RelayResult, letter: string, index: number, timeMs: number): RelayResult {
  const teams = result.teams.map((team) => ({ ...team, legs: [...team.legs] }))
  const team = teams.find((t) => t.letter === letter)
  const leg = team?.legs[index]
  if (!team || !leg) return result

  const stroke = legStroke(result.relay, index)
  team.legs[index] = {
    ...leg,
    timeMs,
    sourceDate: null,
    outsideWindow: false,
    custom: true,
    relaySplit: false,
    unofficial: false,
    signup: false,
  }
  const prior = result.strokeTimes?.[leg.athleteId]
  return {
    ...result,
    teams: retotalTeams(teams),
    strokeTimes: {
      ...result.strokeTimes,
      [leg.athleteId]: {
        name: prior?.name ?? leg.name,
        gender: prior?.gender ?? leg.gender,
        times: {
          ...prior?.times,
          [stroke]: { timeMs, event: leg.event, sourceDate: null, outsideWindow: false, custom: true },
        },
      },
    },
  }
}
