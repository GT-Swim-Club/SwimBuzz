import { DEFAULT_TIME_ZONE, isCcsId, zonedDayKey } from "@swimbuzz/shared"
import { prisma } from "@/lib/prisma"
import { canonicalizeStrokeEvent, normalizeEventName, relaySignupKey } from "@/lib/swim/swim-parse"
import { isEventOrder, type EventOrder, type EventOrderRow } from "@/lib/meet/meet-event-order"
import { isResultStatusesSummary, isSheetSummary, meetHasImportedResults, sheetEntryHasResultData, type SheetEntry } from "@/lib/meet/meet-sheet-summary"
import {
  effectiveRelayGender,
  effectiveRelayRound,
  isRelayResultsSummary,
  normalizeRelayLetter,
  relayGenderLabel,
  type RelayGender,
} from "@/lib/meet/relay-results"
import type { HytekEntries, HytekEvent, HytekGender, HytekStroke } from "@/lib/meet/hytek-file"

const TEAM = {
  code: "GTSC",
  name: "Georgia Tech Swim Club",
  shortName: "Georgia Tech",
  // Georgia Swimming. Meet Manager matches a .hy3's team on its code and this together.
  lsc: "GA",
  address: { city: "Atlanta", state: "GA" },
}

export type HytekAthleteProblem = { name: string; slug: string | null; missing: string[] }

/** What the export dialog shows. Any `athletes` or `problems` stop the export; `warnings` don't. */
export type HytekEntriesCheck = {
  swimmers: number
  individuals: number
  relays: number
  athletes: HytekAthleteProblem[]
  problems: string[]
  warnings: string[]
}

const STROKES: Array<[RegExp, HytekStroke]> = [
  [/^free( relay)?$/, "A"],
  [/^back$/, "B"],
  [/^breast$/, "C"],
  [/^fly$/, "D"],
  [/^(im|medley relay)$/, "E"],
]

/** "4x50 Medley Relay" → 200, medley. Null for anything that isn't a standard event. */
export function hytekRace(event: string): { distance: number; stroke: HytekStroke } | null {
  const match = relaySignupKey(event).match(/^(\d+) (.+)$/)
  const stroke = match && STROKES.find(([pattern]) => pattern.test(match[2]))?.[1]
  return stroke ? { distance: Number(match[1]), stroke } : null
}

const isMixedRow = (row: EventOrderRow) =>
  /\bmixed\b/i.test(row.event) || (row.women != null && row.women === row.men)

/** The meet packet's number for an event, and whether women and men share it. */
export function findPacketEvent(
  order: EventOrder,
  event: string,
  gender: HytekGender
): { number: number; mixed: boolean } | null {
  const key = relaySignupKey(event)
  const rows = order.sessions.flatMap((s) => s.rows).filter((row) => relaySignupKey(row.event) === key)
  if (gender !== "X") {
    for (const row of rows) {
      if (isMixedRow(row)) continue
      const number = gender === "F" ? row.women : row.men
      if (number != null) return { number, mixed: false }
    }
    // A relay of one gender never belongs in a mixed event; a swimmer's own event can be mixed.
    if (/\brelay\b/i.test(event)) return null
  }
  const mixed = rows.find(isMixedRow)
  const number = mixed?.women ?? mixed?.men
  return number != null ? { number, mixed: true } : null
}

/** "1:02.45" → 62.45; null for NT or blank; undefined when it can't be read. */
export function seedSeconds(raw: string | null | undefined): number | null | undefined {
  const text = (raw ?? "").trim()
  if (!text || /^nt$/i.test(text)) return null
  const match = text.match(/^(?:(\d+):)?(\d{1,2}(?:\.\d{1,2})?)\s*[YSL]?$/i)
  if (!match) return undefined
  const seconds = Number(match[1] ?? 0) * 60 + Number(match[2])
  return seconds > 0 ? seconds : null
}

export type HytekEntriesExport = { check: HytekEntriesCheck; entries: HytekEntries }

/**
 * A meet's entries for Hy-Tek: the team summary's individual events and the published relays (never
 * drafts), each with its seed. Null when the meet doesn't exist.
 */
export async function loadHytekEntries(meetId: string): Promise<HytekEntriesExport | null> {
  const meet = await prisma.meet.findUnique({
    where: { id: meetId },
    select: {
      name: true,
      location: true,
      startsAt: true,
      endsAt: true,
      timeZone: true,
      course: true,
      eventOrder: true,
      entriesSheetSummary: true,
      relayResultsSummary: true,
      resultStatusesSummary: true,
      _count: { select: { swims: true } },
    },
  })
  if (!meet) return null

  const problems = new Set<string>()
  const warnings = new Set<string>()
  const sheetRows = isSheetSummary(meet.entriesSheetSummary) ? meet.entriesSheetSummary.entries : []
  const relayRows = isRelayResultsSummary(meet.relayResultsSummary) ? meet.relayResultsSummary.entries : []
  const order = isEventOrder(meet.eventOrder) ? meet.eventOrder : { sessions: [] }

  if (
    meetHasImportedResults({
      swimCount: meet._count.swims,
      resultStatusEntries: isResultStatusesSummary(meet.resultStatusesSummary) ? meet.resultStatusesSummary.entries : null,
      relayResults: relayRows,
    })
  ) {
    problems.add("This meet already has results.")
  }
  if (order.sessions.length === 0) problems.add("Add the meet packet first so events have their numbers.")

  const individualRows = sheetRows.filter(
    (e) => e.entryType === "individual" && !e.rosterOnly && !e.isRelayLeadoff && Boolean(e.event)
  )
  const publishedRows = relayRows.filter(
    (e) => e.entryType === "relay_team" && e.manual === true && !sheetEntryHasResultData(e)
  )

  const ids = new Set<string>()
  for (const e of individualRows) ids.add(e.athleteId)
  for (const e of publishedRows) for (const s of e.relaySwimmers ?? []) if (s.athleteId) ids.add(s.athleteId)
  const athletes = await prisma.athlete.findMany({
    where: { id: { in: [...ids] } },
    select: {
      id: true,
      slug: true,
      firstName: true,
      lastName: true,
      preferredName: true,
      gender: true,
      dob: true,
      ccsId: true,
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  })
  const byId = new Map(athletes.map((a) => [a.id, a]))
  const genders = new Map<string, RelayGender>(athletes.map((a) => [a.id, a.gender]))

  /** The event as Hy-Tek needs it, or null with the reason noted. */
  function resolveEvent(event: string, gender: HytekGender): HytekEvent | null {
    const label = `${relayGenderLabel(gender)} ${canonicalizeStrokeEvent(event).replace(/\bMixed\s+/i, "")}`
    const race = hytekRace(event)
    if (!race) {
      problems.add(`${label} isn't an event Hy-Tek files can hold.`)
      return null
    }
    const packet = findPacketEvent(order, event, gender)
    if (!packet) {
      if (order.sessions.length > 0) problems.add(`${label} has no event number in the meet packet.`)
      return null
    }
    return { number: packet.number, gender: packet.mixed ? "X" : gender, ...race }
  }

  function resolveSeed(raw: string | undefined, who: string): number | null {
    const seed = seedSeconds(raw)
    if (seed === undefined) problems.add(`${who} has a seed time that can't be read: "${raw}".`)
    else if (seed === null) warnings.add(`${who} will be entered as NT.`)
    return seed ?? null
  }

  const individuals: HytekEntries["individuals"] = []
  const seen = new Set<string>()
  for (const e of individualRows) {
    const athlete = byId.get(e.athleteId)
    const event = canonicalizeStrokeEvent(e.event)
    if (!athlete) {
      problems.add(`${e.athleteName} (${event}) isn't on the roster.`)
      continue
    }
    const who = `${athlete.firstName} ${athlete.lastName}'s ${event}`
    if (e.round === "finals") {
      warnings.add(`${who} is a finals swim, so it's left out.`)
      continue
    }
    const key = `${e.athleteId}|${event.toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    const resolved = resolveEvent(e.event, athlete.gender)
    const seed = resolveSeed(e.seedTime, who)
    if (resolved) individuals.push({ swimmerId: athlete.id, event: resolved, seed })
  }

  const relays: HytekEntries["relays"] = []
  const relayKey = (e: SheetEntry) =>
    `${relaySignupKey(normalizeEventName(e.event))}|${effectiveRelayGender(e, genders)}|${normalizeRelayLetter(e.relayLetter) ?? "A"}`
  const enteredRelays = new Set(publishedRows.filter((e) => effectiveRelayRound(e) !== "F").map(relayKey))
  for (const e of publishedRows) {
    const gender = effectiveRelayGender(e, genders)
    const letter = normalizeRelayLetter(e.relayLetter) ?? "A"
    const who = `${relayGenderLabel(gender)} ${canonicalizeStrokeEvent(e.event).replace(/\bMixed\s+/i, "")} ${letter}`.trim()
    if (effectiveRelayRound(e) === "F") {
      // The prelims lineup is the entry; a finals lineup is only for the day itself.
      if (!enteredRelays.has(relayKey(e))) warnings.add(`${who} only has a finals lineup, so it's left out.`)
      continue
    }
    if (!gender) {
      problems.add(`${who} needs to be women's, men's or mixed.`)
      continue
    }
    if (letter.length !== 1) {
      problems.add(`${who} needs a single relay letter.`)
      continue
    }
    const legs = [...(e.relaySwimmers ?? [])].sort((a, b) => a.leg - b.leg).map((s) => s.athleteId)
    if (legs.length !== 4 || legs.some((id) => !id || !byId.has(id))) {
      problems.add(`${who} needs four swimmers from the roster.`)
      continue
    }
    const resolved = resolveEvent(e.event, gender)
    const seed = resolveSeed(e.seedTime, who)
    if (resolved) relays.push({ letter, event: resolved, seed, legs: legs as string[] })
  }

  if (individualRows.length + publishedRows.length === 0) {
    problems.add("There are no entries or published relays to export yet.")
  }

  const missing: HytekAthleteProblem[] = []
  const swimmers: HytekEntries["swimmers"] = []
  for (const a of athletes) {
    const lacks = [...(a.ccsId && isCcsId(a.ccsId) ? [] : ["CCS ID"]), ...(a.dob ? [] : ["birthday"])]
    if (lacks.length > 0 || !a.ccsId || !a.dob) {
      missing.push({ name: `${a.lastName}, ${a.firstName}`, slug: a.slug, missing: lacks })
      continue
    }
    // Birthdays are stored as midnight Eastern.
    swimmers.push({ ...a, ccsId: a.ccsId, dob: zonedDayKey(a.dob, DEFAULT_TIME_ZONE) })
  }

  individuals.sort((a, b) => a.event.number - b.event.number)
  relays.sort((a, b) => a.event.number - b.event.number || a.letter.localeCompare(b.letter))

  const startDay = zonedDayKey(meet.startsAt, meet.timeZone)
  return {
    check: {
      swimmers: athletes.length,
      individuals: individuals.length,
      relays: relays.length,
      athletes: missing,
      problems: [...problems],
      warnings: [...warnings],
    },
    entries: {
      meet: {
        name: meet.name,
        facility: meet.location ?? "",
        startDay,
        endDay: meet.endsAt ? zonedDayKey(meet.endsAt, meet.timeZone) : startDay,
        course: meet.course,
      },
      team: TEAM,
      swimmers,
      individuals,
      relays,
      createdAt: new Date(),
    },
  }
}
