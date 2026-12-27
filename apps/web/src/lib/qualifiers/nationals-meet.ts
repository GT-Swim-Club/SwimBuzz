import type { Course, Gender } from "@prisma/client"
import { formatSeasonLabel } from "@swimbuzz/shared"
import { prisma } from "@/lib/prisma"
import { MeetInputError } from "@/lib/meet/meet-input"
import { defaultMeetIconPng, loadMeetIconPng } from "@/lib/meet/meet-icon-png"
import { resolveSignupEventOptions } from "@/lib/meet/meet-signup"
import { isEventOrder } from "@/lib/meet/meet-event-order"
import { eventOrderWithHeats, type EventOrderWithHeats } from "@/lib/meet/event-heats"
import {
  coerceMeetPlaceTimes,
  fieldPlaceLookup,
  placeTimesLookup,
  type MeetPlaceTimes,
  type PlaceTimes,
} from "@/lib/meet/place-times"
import { canonicalizeStrokeEvent } from "@/lib/swim/swim-parse"
import { canonicalRelayEvent } from "@/lib/meet/relay-builder"

export type NationalsMeetRef = { id: string; name: string; slug: string | null }

/** Key for an individual event's number: "F|50 back". */
function eventNumberKey(gender: Gender, event: string) {
  return `${gender}|${canonicalizeStrokeEvent(event).toLowerCase()}`
}

/** Key for a relay's number: "F|200 free relay", a mixed relay's under "X". */
function relayNumberKey(gender: "F" | "M" | "X", event: string) {
  return `${gender}|${canonicalRelayEvent(event).toLowerCase()}`
}

const MIXED_RELAY = /\b(mixed|co-?ed)\b/i

/** A relay in the Nationals order of events, by side ("X" for a mixed relay, numbered once). */
export type NationalsOrderRelay = { gender: "F" | "M" | "X"; event: string; number: number }

/**
 * The season's Nationals meet (picked by a coach on the Nationals page) and its individual events'
 * numbers from the meet's order of events, by gender. No link, a deleted meet, or a meet without
 * an order of events gives no numbers.
 */
export async function loadNationalsMeet(season: string): Promise<{
  meet: NationalsMeetRef | null
  eventNumber: (gender: Gender, event: string) => number | null
  /** A relay's number ("200 Free Relay" or "4x50 Freestyle Relay"), a mixed relay's under "X". */
  relayEventNumber: (gender: "F" | "M" | "X", event: string) => number | null
  /** Every relay in the order of events, in its spelling ("4x50 Mixed Free Relay"). */
  relays: NationalsOrderRelay[]
}> {
  const row = await prisma.nationalsMeet.findUnique({
    where: { season },
    select: { meet: { select: { id: true, name: true, slug: true, eventOrder: true, deletedAt: true } } },
  })
  // A meet in Recently Deleted keeps its link (restoring it brings the numbers back) but shows none.
  const link = row && !row.meet.deletedAt ? row : null
  const numbers = new Map<string, number>()
  const relayNumbers = new Map<string, number>()
  const relays: NationalsOrderRelay[] = []
  for (const option of resolveSignupEventOptions(link?.meet.eventOrder)) {
    if (option.isRelay) {
      // A mixed relay is one event, numbered on whichever side the order gives it.
      const sides = MIXED_RELAY.test(option.event)
        ? ([["X", option.women ?? option.men]] as const)
        : ([["F", option.women], ["M", option.men]] as const)
      for (const [gender, number] of sides) {
        const key = relayNumberKey(gender, option.event)
        if (number == null || number <= 0 || relayNumbers.has(key)) continue
        relayNumbers.set(key, number)
        relays.push({ gender, event: option.event, number })
      }
      continue
    }
    for (const [gender, number] of [["F", option.women], ["M", option.men]] as const) {
      const key = eventNumberKey(gender, option.event)
      if (number != null && number > 0 && !numbers.has(key)) numbers.set(key, number)
    }
  }
  return {
    meet: link ? { id: link.meet.id, name: link.meet.name, slug: link.meet.slug } : null,
    eventNumber: (gender, event) => numbers.get(eventNumberKey(gender, event)) ?? null,
    relayEventNumber: (gender, event) => relayNumbers.get(relayNumberKey(gender, event)) ?? null,
    relays,
  }
}

export type NationalsEventOrder = {
  /** Every session and event (relays too), with each event's heat count from the heat sheets. */
  order: EventOrderWithHeats
  /** Last season's Nationals champion, 8th, 16th and 24th place times, or null without any. */
  placeTimes: ((gender: "F" | "M", event: string) => PlaceTimes | null) | null
  /** Where those times are from, the footnote to their headers' "*": "2026 Nationals". */
  placeTimesNote: string | null
}

/** "2026-2027" → "2025-2026". */
function previousSeason(season: string): string {
  const start = Number(season.split("-")[0])
  return `${start - 1}-${start}`
}

type LastNationals = {
  name: string
  season: string
  course: Course
  startsAt: Date | null
  placeTimes: MeetPlaceTimes
}

/** Last season's Nationals meet with the place times from its results PDF, or null without them. */
async function loadLastNationals(season: string): Promise<LastNationals | null> {
  const last = await prisma.nationalsMeet.findUnique({
    where: { season: previousSeason(season) },
    select: {
      meet: { select: { name: true, season: true, course: true, startsAt: true, placeTimes: true, deletedAt: true } },
    },
  })
  if (!last || last.meet.deletedAt) return null
  const placeTimes = coerceMeetPlaceTimes(last.meet.placeTimes)
  return placeTimes ? { ...last.meet, placeTimes } : null
}

export type LastNationalsPlace = {
  /** The year last season's Nationals was swum (2026 for 2025–26), naming the rank column ("’26 Rank"). */
  year: number
  /** Where a time would have placed in its prelims (or timed final), or null for an event without a field. */
  place: (gender: "F" | "M", event: string, timeMs: number) => number | null
}

/**
 * Where a swim in `course` would have placed in last season's Nationals prelims (or timed final),
 * from its results' whole field per event. Null without last season's field, or in another course.
 */
export async function loadLastNationalsPlace(season: string, course: Course): Promise<LastNationalsPlace | null> {
  const last = await loadLastNationals(season)
  if (!last || last.course !== course) return null
  return { year: nationalsYear(last), place: fieldPlaceLookup(last.placeTimes) }
}

/** The year a Nationals was swum; a season's Nationals is in the spring, so its second year without a date. */
function nationalsYear(meet: { startsAt: Date | null; season: string }): number {
  return meet.startsAt?.getUTCFullYear() ?? Number(meet.season.split("-")[1])
}

/**
 * The season's Nationals meet's order of events, with last season's Nationals place times (from
 * its results PDF) to show beside it. Null with no linked meet, a deleted one, or a meet without
 * an order of events.
 */
export async function loadNationalsEventOrder(season: string): Promise<NationalsEventOrder | null> {
  const [row, last] = await Promise.all([
    prisma.nationalsMeet.findUnique({
      where: { season },
      select: {
        meet: { select: { eventOrder: true, heatSheetSummary: true, finalsHeatSheetSummary: true, deletedAt: true } },
      },
    }),
    loadLastNationals(season),
  ])
  if (!row || row.meet.deletedAt || !isEventOrder(row.meet.eventOrder)) return null
  return {
    order: eventOrderWithHeats(row.meet.eventOrder, row.meet),
    placeTimes: last ? placeTimesLookup(last.placeTimes) : null,
    placeTimesNote: last ? `${nationalsYear(last)} Nationals` : null,
  }
}

/**
 * The Nationals meet's icon as a PNG for the qualifiers PDF's header: the season's Nationals meet's,
 * else last season's (the same meet a year on, likely with the same logo), else the default. Null without a
 * Nationals meet either season.
 */
export async function loadNationalsIconPng(season: string): Promise<Uint8Array | null> {
  const links = await prisma.nationalsMeet.findMany({
    where: { season: { in: [season, previousSeason(season)] } },
    select: { season: true, meet: { select: { iconUrl: true, deletedAt: true } } },
  })
  const iconUrl = (forSeason: string) => {
    const link = links.find((l) => l.season === forSeason)
    return link && !link.meet.deletedAt ? link.meet.iconUrl : null
  }
  for (const url of [iconUrl(season), iconUrl(previousSeason(season))]) {
    const png = url ? await loadMeetIconPng(url) : null
    if (png) return png
  }
  return links.some((l) => !l.meet.deletedAt) ? defaultMeetIconPng() : null
}

/**
 * Links `meetId` as the season's Nationals meet, or clears the link (null). The soft-delete policy
 * refuses linking a deleted meet.
 */
/** The meet (not in Recently Deleted) that is a season's Nationals, if any. */
export async function seasonNationalsHolder(season: string): Promise<{ id: string; name: string } | null> {
  const link = await prisma.nationalsMeet.findUnique({ where: { season }, select: { meetId: true } })
  if (!link) return null
  // The shared client hides deleted meets, so a trashed holder leaves the season free.
  return prisma.meet.findUnique({ where: { id: link.meetId }, select: { id: true, name: true } })
}

/**
 * Before saving a meet with its Nationals switch on: one meet per season, so another meet already
 * holding `season` refuses the save (the edit form disables the switch then too).
 */
export async function assertNationalsAvailable(season: string, meetId: string | null) {
  const holder = await seasonNationalsHolder(season)
  if (holder && holder.id !== meetId) {
    throw new MeetInputError(`${holder.name} is already the ${formatSeasonLabel(season)} Nationals meet`)
  }
}

/**
 * After a meet saves, apply its Nationals switch: link it as its season's Nationals, or unlink it.
 * A link left in a season the meet moved out of is dropped either way.
 */
export async function applyMeetNationals(meetId: string, season: string, on: boolean) {
  await prisma.nationalsMeet.deleteMany({ where: { meetId, ...(on ? { season: { not: season } } : {}) } })
  if (on) {
    await prisma.nationalsMeet.upsert({
      where: { season },
      create: { season, meetId },
      update: { meetId },
    })
  }
}

/** Whether a meet is its season's Nationals (for the edit form's switch). */
export async function isNationalsMeet(meetId: string, season: string) {
  const link = await prisma.nationalsMeet.findUnique({ where: { season }, select: { meetId: true } })
  return link?.meetId === meetId
}
