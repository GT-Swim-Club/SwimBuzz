import type { RelayLineup, RelayShareEvent } from "@swimbuzz/shared"
import { formatTime } from "@/lib/utils"
import {
  applyLineupTeams,
  isMedleyRelay,
  legFor,
  lineupKey,
  normalizeResult,
  rebuildAlternates,
  RELAY_LETTERS,
  retotalTeams,
  slotTime,
  type Leg,
  type LineupTeam,
  type RelayResult,
  type RelayTeam,
} from "@swimbuzz/shared/relay-lineup"
import { canonicalizeStrokeEvent, relaySignupKey } from "@/lib/swim/swim-parse"

export * from "@swimbuzz/shared/relay-lineup"

// Pure relay builder lineup logic shared by the relays summary and the builder (client-safe).

export const FALLBACK_RELAY_EVENTS = [
  "100 Free Relay",
  "100 Medley Relay",
  "200 Free Relay",
  "400 Free Relay",
  "800 Free Relay",
  "200 Medley Relay",
  "400 Medley Relay",
]

/** Swim time windows, widest first. `days: null` = all time. */
export const TIME_WINDOWS: { label: string; days: number | null }[] = [
  { label: "All time", days: null },
  { label: "Last 3 years", days: 1095 },
  { label: "Last 2 years", days: 730 },
  { label: "Last 1 year", days: 365 },
  { label: "Last 6 months", days: 180 },
]

/** A "Times from" window in brief, for the builder's status: "All Time", "3Y", "1Y", "6M". */
export function timeWindowTag(days: number | null): string {
  if (days == null) return "All Time"
  if (days % 365 === 0) return `${days / 365}Y`
  if (days % 30 === 0) return `${days / 30}M`
  return `${days}D`
}

/** Days in a window, with all time as unbounded — for "prefer is no wider than limit". */
export function windowDays(days: number | null): number {
  return days ?? Infinity
}

/** Default number of relays (A, B, …) for a fresh optimal lineup. */
export const DEFAULT_RELAY_COUNT = 2

export type RelayGenderCode = "M" | "F" | "X"

export type AthleteOption = {
  id: string
  name?: string
  gender?: "M" | "F"
}

export type SignupPool = "all" | "meet" | "relay"

/** Free relays: `legOrder[rank]` is the 0-based leg the rank-th fastest swimmer takes (0 = fastest). */
export type LegOrder = number[]

export const LEG_ORDER_PRESETS: { label: string; order: LegOrder }[] = [
  { label: "Fastest anchors, 2nd fastest leads off", order: [3, 0, 1, 2] },
  { label: "Fastest leads off, 2nd fastest anchors", order: [0, 3, 1, 2] },
  { label: "Fastest to slowest", order: [0, 1, 2, 3] },
  { label: "Slowest to fastest", order: [3, 2, 1, 0] },
]

export function isLegOrder(value: unknown): value is LegOrder {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    [0, 1, 2, 3].every((leg) => value.includes(leg))
  )
}

/** "Auto" for no order, a preset's label, else "Custom". */
export function legOrderLabel(order: LegOrder | null | undefined): string {
  if (!order) return "Auto"
  return LEG_ORDER_PRESETS.find((p) => p.order.join() === order.join())?.label ?? "Custom"
}

/** How the builder picks times and swimmers; saved with a draft so reopening it restores them. */
export type BuildSettings = {
  /** "Times from": swims older than this are ignored. */
  limitDays: number | null
  /** "Prefer times from": older swims are used only as a fallback (date shown in red). */
  withinDays: number | null
  signupPool: SignupPool
  /** Pool swimmers opted out via Filter athletes. */
  excludedIds: string[]
  /** Meet signups outside the chosen pool that were opted in via Filter athletes. */
  addedIds: string[]
  /** Free relays: which leg each speed rank swims. null/absent = Auto (fastest after the lead-off first). */
  legOrder?: LegOrder | null
}

// --- Relay events (gender + event) ---------------------------------------------------------

/** Packet "4x50 Freestyle Relay" → "200 Free Relay". */
export function canonicalRelayEvent(event: string): string {
  // Strip "Mixed" first so "Mixed 4x50 Freestyle Relay" still canonicalizes to "200 Free Relay".
  return canonicalizeStrokeEvent(event.replace(/\bMixed\s+/gi, ""))
    .replace(/\s+/g, " ")
    .trim()
}

export function relayGenderLabel(gender: RelayGenderCode): string {
  return gender === "F" ? "Women" : gender === "M" ? "Men" : "Mixed"
}

/** One relay the team can enter: a gender + relay event. */
export type RelayEventSlot = {
  slug: string
  gender: RelayGenderCode
  /** Canonical event, e.g. "200 Medley Relay". */
  event: string
  /** "Women 200 Medley Relay". */
  label: string
  /** Meet event number for this gender, when the event order has one. */
  number?: number | null
}

export function relaySlotSlug(gender: RelayGenderCode, event: string): string {
  return `${relayGenderLabel(gender).toLowerCase()}-${relaySignupKey(event).replace(/[^a-z0-9]+/g, "-")}`
}

export function relaySlot(gender: RelayGenderCode, event: string): RelayEventSlot {
  const canonical = canonicalRelayEvent(event)
  return {
    slug: relaySlotSlug(gender, canonical),
    gender,
    event: canonical,
    label: `${relayGenderLabel(gender)} ${canonical}`,
  }
}

export function slotMatches(slot: Pick<RelayEventSlot, "gender" | "event">, gender: string, event: string) {
  return slot.gender === gender && relaySignupKey(slot.event) === relaySignupKey(canonicalRelayEvent(event))
}

const SLOT_GENDER_ORDER: RelayGenderCode[] = ["F", "M", "X"]

/**
 * Relay events for a meet — from the event order (Women/Men by event numbers, "Mixed" by name),
 * plus anything already published or drafted. Women, Men, Mixed; meet order within each.
 */
export function relayEventSlots(
  eventOrder: { event: string; women: number | null; men: number | null }[],
  extra: { gender: string; event: string }[]
): RelayEventSlot[] {
  const slots: RelayEventSlot[] = []
  const add = (gender: string, event: string) => {
    if (gender !== "M" && gender !== "F" && gender !== "X") return
    if (slots.some((s) => slotMatches(s, gender, event))) return
    slots.push(relaySlot(gender, event))
  }
  for (const row of eventOrder) {
    if (/\bmixed\b/i.test(row.event)) {
      add("X", row.event)
      continue
    }
    if (row.women != null || row.men == null) add("F", row.event)
    if (row.men != null || row.women == null) add("M", row.event)
  }
  for (const item of extra) add(item.gender, item.event)
  for (const slot of slots) {
    // A "Mixed" row numbers only the mixed relay, and the Women/Men rows only their own.
    const row = eventOrder.find(
      (r) => /\bmixed\b/i.test(r.event) === (slot.gender === "X") && slotMatches(slot, slot.gender, r.event)
    )
    slot.number = !row
      ? null
      : slot.gender === "F"
        ? row.women
        : slot.gender === "M"
          ? row.men
          : (row.women ?? row.men)
  }
  return SLOT_GENDER_ORDER.flatMap((gender) => slots.filter((s) => s.gender === gender))
}

/** A relay event's published lineups, for Share (PNG/PDF). */
export function relayShareEvent(slot: RelayEventSlot, published: RelayLineup[]): RelayShareEvent {
  return {
    number: slot.number ?? (published.find((relay) => relay.eventNumber > 0)?.eventNumber || null),
    name: slot.label.replace(/ Relay$/, ""),
    relays: published,
  }
}

// --- Athlete pool --------------------------------------------------------------------------

/** Whether a sign-up relay preference ("200 Freestyle Mixed Relay") covers this builder relay. */
export function relayPreferenceMatches(pref: string, event: string, gender: string): boolean {
  if (relaySignupKey(pref) !== relaySignupKey(event)) return false
  return /\bmixed\b/i.test(pref) === (gender === "X")
}

/** Athletes of the relay's gender in the chosen sign-up pool. */
export function poolAthletesFor(
  athletes: AthleteOption[],
  gender: string,
  event: string,
  signupPool: SignupPool,
  signupRelayPrefs: Record<string, string[]> | null
): AthleteOption[] {
  return athletes.filter((a) => {
    if (gender === "X" ? a.gender !== "M" && a.gender !== "F" : a.gender !== gender) return false
    if (signupPool === "all" || !signupRelayPrefs) return true
    const prefs = signupRelayPrefs[a.id]
    if (!prefs) return false
    if (signupPool === "meet") return true
    return prefs.some((pref) => relayPreferenceMatches(pref, event, gender))
  })
}

/**
 * The athletes the "Filter athletes" list offers and those currently in the build. The list always
 * covers everyone signed up for the meet; swimmers outside the chosen pool start unchecked and
 * join via `addedIds`, while `excludedIds` drops swimmers the pool would otherwise include.
 */
export function refinedPoolFor(
  athletes: AthleteOption[],
  gender: string,
  event: string,
  settings: { signupPool: SignupPool; excludedIds: string[]; addedIds: string[] },
  signupRelayPrefs: Record<string, string[]> | null
): { options: AthleteOption[]; baseIds: Set<string>; included: AthleteOption[] } {
  const base = poolAthletesFor(athletes, gender, event, settings.signupPool, signupRelayPrefs)
  const baseIds = new Set(base.map((a) => a.id))
  // "All athletes" already covers the meet's signups; otherwise widen to every meet signup.
  const options =
    settings.signupPool === "all" ? base : poolAthletesFor(athletes, gender, event, "meet", signupRelayPrefs)
  const excluded = new Set(settings.excludedIds)
  const added = new Set(settings.addedIds)
  const included = options.filter((a) => (baseIds.has(a.id) ? !excluded.has(a.id) : added.has(a.id)))
  return { options, baseIds, included }
}

// --- Optimal lineups -----------------------------------------------------------------------

export async function fetchOptimalRelay(
  params: {
    meetId: string
    event: string
    course: string
    gender: string
    relayCount: number
    withinDays?: number | null
    limitDays?: number | null
    athleteIds?: string[] | null
    /** Times given at an intrasquad's sign-ups, by athlete id then stroke. */
    signupTimes?: Record<string, Record<string, number>>
  },
  signal?: AbortSignal
): Promise<{ ok: true; result: RelayResult } | { ok: false; error: string }> {
  const res = await fetch("/api/relays/optimal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      meetId: params.meetId,
      relayEvent: params.event,
      course: params.course,
      gender: params.gender,
      relayCount: params.relayCount,
      withinDays: params.withinDays ?? null,
      limitDays: params.limitDays ?? null,
      ...(params.athleteIds ? { athleteIds: params.athleteIds } : {}),
      ...(params.signupTimes ? { signupTimes: params.signupTimes } : {}),
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) return { ok: false, error: data.error ?? "Something went wrong" }
  return { ok: true, result: normalizeResult(data) }
}

/** A relay round in the builder, at a meet with a finals session. */
export type BuilderRound = "P" | "F"

/**
 * Which published relays a round reads, best first: one-round meets prefer the round-less lineup
 * (then finals, then prelims); prelims reads its own lineup, else the round-less one (every
 * lineup saved before rounds existed); finals reads only its own — none means it follows prelims.
 */
const PUBLISHED_ROUND_RANK: Record<"all" | BuilderRound, Partial<Record<RelayLineup["round"], number>>> = {
  all: { "": 0, F: 1, P: 2 },
  P: { P: 0, "": 1 },
  F: { F: 0 },
}

/** Published lineups for this relay event, one per letter (for `round`, or the best of any round). */
export function publishedTeamsFor(
  published: RelayLineup[],
  event: string,
  gender: string,
  round?: BuilderRound
): LineupTeam[] {
  const key = relaySignupKey(canonicalRelayEvent(event))
  const rank = PUBLISHED_ROUND_RANK[round ?? "all"]
  const byLetter = new Map<string, RelayLineup>()
  for (const relay of published) {
    if (relay.gender !== gender) continue
    if (relaySignupKey(canonicalRelayEvent(relay.event)) !== key) continue
    if (relay.legs.length !== 4 || relay.legs.some((leg) => !leg.athleteId)) continue
    const relayRank = rank[relay.round]
    if (relayRank == null) continue
    const current = byLetter.get(relay.letter)
    if (!current || relayRank < (rank[current.round] ?? Infinity)) {
      byLetter.set(relay.letter, relay)
    }
  }
  return [...byLetter.values()]
    .sort((a, b) => a.letter.localeCompare(b.letter))
    .map((relay) => ({
      letter: relay.letter,
      legs: relay.legs.map((leg) => ({ athleteId: leg.athleteId as string, name: leg.name })),
    }))
}

/** The saved draft's lineup for a round (finals follows prelims unless the draft has its own). */
export function draftTeamsFor(
  draft: RelaySlotData["draft"],
  round?: BuilderRound
): LineupTeam[] | null {
  if (!draft) return null
  return round === "F" ? (draft.finalsTeams ?? draft.teams) : draft.teams
}

/**
 * The event's published lineup with the custom times it was published with. Published relays
 * only record who swims, so the times come from the draft publishing saved, wherever the same
 * swimmer is still on that leg. Finals with no lineup of its own is the prelims lineup.
 */
export function publishedLineup(data: RelaySlotData, round?: BuilderRound): LineupTeam[] {
  let teams = publishedTeamsFor(data.published, data.slot.event, data.slot.gender, round)
  if (round === "F" && teams.length === 0) {
    teams = publishedTeamsFor(data.published, data.slot.event, data.slot.gender, "P")
  }
  const saved = data.draft?.published ? draftTeamsFor(data.draft, round) : null
  if (!saved) return teams
  return teams.map((team) => {
    const savedLegs = saved.find((t) => t.letter === team.letter)?.legs ?? []
    return {
      ...team,
      legs: team.legs.map((leg, i) => {
        const savedLeg = savedLegs[i]
        return savedLeg?.custom && savedLeg.timeMs != null && savedLeg.athleteId === leg.athleteId
          ? { ...leg, timeMs: savedLeg.timeMs, custom: true }
          : leg
      }),
    }
  })
}

/** Results are in for this round of the event (a timed-final result counts for both rounds). */
export function relayRoundSwum(published: RelayLineup[], round: BuilderRound): boolean {
  return published.some(
    (relay) => (relay.resultTime != null || relay.place != null) && (relay.round === round || relay.round === "")
  )
}

/**
 * The finals lineup the builder opens with when it isn't simply following prelims: the draft's own
 * finals lineup, else a published finals lineup that differs from the published prelims one.
 */
export function initialFinalsLineup(data: RelaySlotData): LineupTeam[] | null {
  const draft = pendingDraft(data)
  if (draft) return draft.finalsTeams ?? null
  const finals = publishedTeamsFor(data.published, data.slot.event, data.slot.gender, "F")
  if (finals.length === 0) return null
  const withTimes = publishedLineup(data, "F")
  return lineupKey(withTimes) === lineupKey(publishedLineup(data, "P")) ? null : withTimes
}

/** How a working relay compares with the published relay of the same letter. */
export type RelayComparison = {
  /** The published relay, re-timed with the working lineup's times; null when the letter is new. */
  published: RelayTeam | null
  /** Legs (0-based) whose swimmer differs from the published relay. */
  changedLegs: number[]
  /** Working total minus published total (negative = faster); null when either is untimed. */
  diffMs: number | null
}

/**
 * Each working relay against the published lineup — `published` comes re-timed by the same
 * times as the working lineup (applyLineupTeams), so the difference is like for like.
 */
export function compareWithPublished(working: RelayTeam[], published: RelayTeam[]): Map<string, RelayComparison> {
  const byLetter = new Map(published.map((team) => [team.letter, team]))
  return new Map(
    working.map((team) => {
      const match = byLetter.get(team.letter) ?? null
      const changedLegs = team.legs.flatMap((leg, i) => (match?.legs[i]?.athleteId === leg.athleteId ? [] : [i]))
      const diffMs = match && team.totalMs != null && match.totalMs != null ? team.totalMs - match.totalMs : null
      return [team.letter, { published: match, changedLegs, diffMs }]
    })
  )
}

/** "−0.84" / "+1.20" / "±0.00" for a projected time difference. */
export function formatTimeDiff(ms: number): string {
  const rounded = Math.round(ms / 10) * 10
  const abs = Math.abs(rounded)
  const text = abs >= 60000 ? formatTime(abs) : (abs / 1000).toFixed(2)
  return `${rounded < 0 ? "\u2212" : rounded > 0 ? "+" : "\u00b1"}${text}`
}

/** Identifies builder settings regardless of id order, to tell whether they match a saved draft's. */
/**
 * The builder's settings before a coach changes any: times from the last year, and signups narrow
 * the pool when there are any.
 */
export function defaultBuildSettings(hasSignups: boolean): BuildSettings {
  return {
    limitDays: 365,
    // No wider than "Times from" (the builder clamps it), so it changes nothing by default.
    withinDays: 365,
    signupPool: hasSignups ? "relay" : "all",
    excludedIds: [],
    addedIds: [],
    legOrder: null,
  }
}

export function settingsKey(settings: BuildSettings): string {
  return JSON.stringify([
    settings.limitDays,
    settings.withinDays,
    settings.signupPool,
    [...settings.excludedIds].sort(),
    [...settings.addedIds].sort(),
    settings.legOrder ?? null,
  ])
}

/**
 * Reorders each free relay's four swimmers by speed (their legs 2–4 time, NT last) onto the legs
 * in `order`, re-timing each leg. Medley relays are fixed by stroke, so they come back as-is.
 */
export function applyLegOrder(result: RelayResult, order: LegOrder | null | undefined): RelayResult {
  if (!order || !isLegOrder(order) || isMedleyRelay(result.relay)) return result
  const rolling = (leg: Leg) => slotTime(result.strokeTimes?.[leg.athleteId], "free", 1)?.timeMs ?? Infinity
  const teams = result.teams.map((team) => {
    if (team.legs.length !== 4) return team
    const legs: Leg[] = new Array(4)
    ;[...team.legs]
      .sort((a, b) => rolling(a) - rolling(b))
      .forEach((leg, rank) => {
        legs[order[rank]] = legFor(result, leg, order[rank])
      })
    return { ...team, legs }
  })
  return { ...result, teams: retotalTeams(teams) }
}

/**
 * A saved lineup shown before its build lands: the swimmers with the leg times saved with it, no
 * alternates yet. The builder shows it dimmed until the build re-times it.
 */
export function provisionalLineupResult(
  event: string,
  course: string,
  lineup: LineupTeam[],
  genders: Map<string, "M" | "F" | undefined>
): RelayResult {
  const applied = applyLineupTeams({ relay: event, course, teams: [], strokeTimes: {} }, lineup, genders)
  const teams = retotalTeams(
    applied.teams.map((team, t) => ({
      ...team,
      legs: team.legs.map((leg, i) => {
        const saved = lineup[t]?.legs[i]?.timeMs
        return leg.timeMs == null && saved != null ? { ...leg, timeMs: saved } : leg
      }),
    }))
  )
  return { ...applied, teams, alternates: [] }
}

/** Keep the first `count` relays; swimmers on dropped relays become alternates again. */
export function truncateTeams(result: RelayResult, count: number): RelayResult {
  const teams = result.teams.slice(0, count)
  return { ...result, teams, alternates: rebuildAlternates(result, teams) }
}

/**
 * Add relays built from swimmers not already on a relay, keeping the existing relays as they
 * are. `extra` is an optimal result for the unused swimmers; its teams are re-lettered after
 * the current ones.
 */
export function appendTeams(result: RelayResult, extra: RelayResult): RelayResult {
  const used = new Set(result.teams.flatMap((team) => team.legs.map((leg) => leg.athleteId)))
  const added = extra.teams
    .filter((team) => team.legs.every((leg) => !used.has(leg.athleteId)))
    .slice(0, RELAY_LETTERS.length - result.teams.length)
    .map((team, i) => ({ ...team, letter: RELAY_LETTERS[result.teams.length + i] }))
  const merged: RelayResult = {
    ...result,
    // Current times win so coach-entered custom times survive.
    strokeTimes: { ...extra.strokeTimes, ...result.strokeTimes },
    teams: [...result.teams, ...added],
  }
  return { ...merged, alternates: rebuildAlternates(merged, merged.teams) }
}

/** Whether every relay event of the meet has a published lineup, with no newer draft waiting. */
export function allRelaysPublished(
  eventOrder: Parameters<typeof relayEventSlots>[0],
  lineups: { gender: string; event: string }[],
  drafts: { gender: string; event: string; published?: boolean }[]
): boolean {
  const slots = relayEventSlots(eventOrder, [...lineups, ...drafts])
  return (
    slots.length > 0 &&
    slots.every(
      (slot) =>
        lineups.some((relay) => slotMatches(slot, relay.gender, relay.event)) &&
        !drafts.some((draft) => !draft.published && slotMatches(slot, draft.gender, draft.event))
    )
  )
}

/** A relay event with its published lineups and saved draft, as the relays page loads it. */
export type RelaySlotData = {
  slot: RelayEventSlot
  published: RelayLineup[]
  /** `published`: saved by publishing, to keep the published lineup's settings — not a draft. */
  draft: {
    teams: LineupTeam[]
    savedAt: string
    optimal?: boolean
    settings?: BuildSettings
    published?: boolean
    /** Finals' own lineup (prelims & finals relays); absent = finals follows `teams`. */
    finalsTeams?: LineupTeam[] | null
    /** Who saved it; null when unknown. */
    savedBy?: string | null
  } | null
  /** Earlier saves of the event (drafts and publishes), newest first, to load again. */
  versions?: RelaySlotVersion[]
  /** Whether the event swims prelims and finals (relayEventRounds); absent = timed final. */
  rounds?: { on: boolean; locked: "rounds" | "timed" | null }
}

/** An earlier save of a relay event's lineup, loadable in the builder. */
export type RelaySlotVersion = {
  id: string
  savedAt: string
  /** Who saved it; null when unknown. */
  savedBy: string | null
  published: boolean
  teams: LineupTeam[]
  /** Finals' own lineup; null = finals followed `teams`. */
  finalsTeams: LineupTeam[] | null
  settings?: BuildSettings
  /** The event swam prelims and finals when saved; absent when not recorded. */
  prelimsFinals?: boolean
}

/** The event's unpublished draft, if any — a draft saved by publishing doesn't count. */
export function pendingDraft(data: RelaySlotData): RelaySlotData["draft"] {
  return data.draft && !data.draft.published ? data.draft : null
}

/**
 * What the builder opens on for a relay event: its draft, else what's published, else optimal.
 * Pass `round` "P" for a prelims & finals relay, so a published finals lineup isn't read as prelims.
 */
export function initialLineup(data: RelaySlotData, round?: BuilderRound): {
  source: "draft" | "published" | "optimal"
  fixed: LineupTeam[] | null
} {
  const draft = pendingDraft(data)
  if (draft) return { source: "draft", fixed: draft.teams }
  const published = publishedLineup(data, round)
  if (published.length > 0) return { source: "published", fixed: published }
  return { source: "optimal", fixed: null }
}

/**
 * Athletes to time for a build: the pool (null = everyone eligible, when it isn't narrowed),
 * plus a kept lineup's swimmers so they stay timed even outside the pool.
 */
export function buildAthleteIds(
  pool: AthleteOption[],
  narrowed: boolean,
  fixed: LineupTeam[] | null
): string[] | null {
  if (!narrowed) return null
  return [...new Set([...pool.map((a) => a.id), ...(fixed ?? []).flatMap((t) => t.legs.map((l) => l.athleteId))])]
}
