import type { Course } from "@prisma/client"
import { athletePreferredName, type NationalsRelay } from "@swimbuzz/shared"
import { prisma } from "@/lib/prisma"
import { canonicalRelayEvent } from "@/lib/meet/relay-builder"
import { relayCandidates, type AthleteName, type Candidate } from "@/lib/records/record-sync"
import { relayKeyInMeet } from "@/lib/records/record-rows"
import { compareSwimEvents } from "@/lib/swim/swim-parse"
import { compareEventNumbers } from "@/lib/qualifiers/qualifier-events"
import type { NationalsOrderRelay } from "@/lib/qualifiers/nationals-meet"
import { formatDisplayTime, formatSwimDate, formatTime } from "@/lib/utils"

type RelayCut = { event: string; gender: "F" | "M"; timeMs: number; note: string | null; isRelay: boolean }

const relayKey = (gender: NationalsRelay["gender"], event: string) =>
  `${gender}|${canonicalRelayEvent(event).toLowerCase()}`

const GENDER_ORDER = { F: 0, M: 1, X: 2 } as const

/**
 * Every Nationals relay event — the standards' relay cuts, plus the mixed relays in the season's
 * Nationals order of events — with our fastest relay of the season in it: official meets in the
 * standards' course only, never a DQ'd team or one without a time. In the Nationals meet's order
 * when it numbers the events, else swim order; women, men, then mixed within an event.
 */
export async function computeSeasonBestRelays({
  season,
  course,
  cuts,
  nationals,
}: {
  season: string
  course: Course
  cuts: RelayCut[]
  nationals: {
    relays: NationalsOrderRelay[]
    relayEventNumber: (gender: NationalsRelay["gender"], event: string) => number | null
  }
}): Promise<NationalsRelay[]> {
  const events = new Map<string, Omit<NationalsRelay, "key" | "eventNumber" | "best">>()
  for (const cut of cuts) {
    if (!cut.isRelay) continue
    const key = relayKey(cut.gender, cut.event)
    if (events.has(key)) continue
    // A cut given as a note ("QUAL for 4x100 Free Relay": qualifying through another relay's cut)
    // shows the note, with no time to measure a margin against.
    const note = cut.note?.trim() || null
    events.set(key, {
      gender: cut.gender,
      event: canonicalRelayEvent(cut.event),
      cutMs: note ? null : cut.timeMs,
      cut: note ?? formatDisplayTime(formatTime(cut.timeMs)),
    })
  }
  // The order of events' mixed relays (the standards have no mixed cuts), and any relay it has
  // that the standards left out.
  for (const relay of nationals.relays) {
    const key = relayKey(relay.gender, relay.event)
    if (!events.has(key)) {
      events.set(key, { gender: relay.gender, event: canonicalRelayEvent(relay.event), cutMs: null, cut: null })
    }
  }
  if (events.size === 0) return []

  const athletes = await prisma.athlete.findMany({
    select: { id: true, slug: true, firstName: true, lastName: true, preferredName: true, gender: true },
  })
  const athleteById = new Map(athletes.map((athlete) => [athlete.id, athlete]))
  const names = new Map<string, AthleteName>(athletes.map((athlete) => [athlete.id, athlete]))
  const candidates = await relayCandidates(names, { season, course })

  const fastest = new Map<string, Candidate>()
  for (const candidate of candidates) {
    const key = relayKey(candidate.gender, candidate.event)
    if (!events.has(key)) continue
    const best = fastest.get(key)
    if (!best || candidate.timeMs < best.timeMs) fastest.set(key, candidate)
  }

  const relays: NationalsRelay[] = [...events].map(([key, event]) => {
    const best = fastest.get(key)
    return {
      key,
      ...event,
      eventNumber: nationals.relayEventNumber(event.gender, event.event),
      best: best
        ? {
            timeMs: best.timeMs,
            time: formatDisplayTime(formatTime(best.timeMs)),
            meetId: best.meetId,
            meetSlug: best.meetSlug ?? null,
            meetName: best.meetName,
            date: formatSwimDate(best.date),
            relayKey: relayKeyInMeet(best.relayKey, best.meetId),
            swimmers: best.swimmers.map((swimmer) => {
              const athlete = swimmer.athleteId ? athleteById.get(swimmer.athleteId) : undefined
              return athlete
                ? { name: athletePreferredName(athlete), athleteId: athlete.id, athleteSlug: athlete.slug || athlete.id }
                : { name: swimmer.name, athleteId: null, athleteSlug: null }
            }),
          }
        : null,
    }
  })
  return relays.sort(
    (a, b) =>
      compareEventNumbers(a.eventNumber, b.eventNumber) ||
      compareSwimEvents(a.event, b.event) ||
      GENDER_ORDER[a.gender] - GENDER_ORDER[b.gender]
  )
}
