import { prisma } from "@/lib/prisma"
import {
  athletePreferredName,
  athletePreferredNameLastFirst,
  coerceScoringTable,
  DEFAULT_INDIVIDUAL_POINTS,
  DEFAULT_RELAY_POINTS,
  type IntrasquadLaneItem,
  type IntrasquadState,
} from "@swimbuzz/shared"
import type { Course, Prisma } from "@prisma/client"
import { defaultBuildSettings } from "@/lib/meet/relay-builder"
import { RELAY_SPLIT_TAG_PREFIX } from "@/lib/meet/relay-results"
import { withRelaySplitSwims } from "../../../soft-delete-policy"
import { entrySwims, type LegTimes, numberEvents, relayLegEvents } from "@swimbuzz/shared/intrasquad"

/** Best flat-start time per athlete and event in one course (relay splits are never read here), ever or in one season. */
export async function loadBests(
  athlete: Prisma.AthleteWhereInput,
  events: string[],
  course: Course,
  season?: string
): Promise<Record<string, Record<string, number>>> {
  if (events.length === 0) return {}
  // Sep–Aug, as `seasonFromDate` has it.
  const start = season ? parseInt(season, 10) : null
  const rows = await prisma.swim.groupBy({
    by: ["athleteId", "event"],
    where: {
      athlete,
      event: { in: events },
      course,
      ...(start ? { date: { gte: new Date(`${start}-09-01`), lt: new Date(`${start + 1}-09-01`) } } : {}),
    },
    _min: { timeMs: true },
  })
  const bests: Record<string, Record<string, number>> = {}
  for (const row of rows) {
    if (row._min.timeMs != null) (bests[row.athleteId] ??= {})[row.event] = row._min.timeMs
  }
  return bests
}

/** Best times of the last year for relay legs, from relay splits as well as flat starts. */
async function loadLegTimes(athleteIds: string[], relayEvents: string[], course: Course): Promise<LegTimes> {
  const events = [...new Set(relayEvents.flatMap(relayLegEvents))]
  if (athleteIds.length === 0 || events.length === 0) return {}
  const days = defaultBuildSettings(true).limitDays ?? 365
  const best = (where: Prisma.SwimWhereInput) =>
    prisma.swim.groupBy({
      by: ["athleteId", "event"],
      where: {
        athleteId: { in: athleteIds },
        event: { in: events },
        course,
        date: { gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000) },
        ...where,
      },
      _min: { timeMs: true },
    })
  const [flat, splits] = await Promise.all([
    best({}),
    withRelaySplitSwims(() => best({ tags: { startsWith: RELAY_SPLIT_TAG_PREFIX } })),
  ])
  const times: LegTimes = {}
  for (const { athleteId, event, _min } of [...flat, ...splits]) {
    if (_min.timeMs == null) continue
    const own = (times[athleteId] ??= {})
    own[event] = Math.min(own[event] ?? Infinity, _min.timeMs)
  }
  return times
}

function sameTimes(before: IntrasquadState, events: { id: string }[], swimmers: { athleteId: string }[]): boolean {
  const eventIds = new Set(before.events.map((e) => e.id))
  const athleteIds = new Set(before.swimmers.map((s) => s.athleteId))
  return events.every((e) => eventIds.has(e.id)) && swimmers.every((s) => athleteIds.has(s.athleteId))
}

/**
 * The whole meet. `before` is the meet as it stood a moment ago: its times on record are used again
 * when they cover the same swimmers and events. "swims" leaves out the roster and times on record.
 */
export async function loadIntrasquadState(meetId: string, before?: IntrasquadState | "swims"): Promise<IntrasquadState | null> {
  // Side by side rather than nested, so the whole meet takes about one round trip.
  const ofMeet = { intrasquad: { meetId } }
  const [meet, events, relays, lanes, swimmers, entries, athletes] = await Promise.all([
    prisma.meet.findUnique({
      where: { id: meetId },
      select: { id: true, course: true, season: true, timeZone: true, scoreByGender: true, scoringTable: true, intrasquad: true },
    }),
    prisma.intrasquadEvent.findMany({ where: ofMeet, orderBy: { number: "asc" } }),
    prisma.intrasquadRelay.findMany({ where: { event: ofMeet }, orderBy: [{ team: "asc" }, { letter: "asc" }] }),
    prisma.intrasquadLane.findMany({ where: { event: ofMeet } }),
    prisma.intrasquadSwimmer.findMany({ where: ofMeet }),
    prisma.intrasquadEntry.findMany({ where: { event: ofMeet } }),
    prisma.athlete.findMany({
      where: { intrasquadSwimmers: { some: ofMeet } },
      select: { id: true, firstName: true, lastName: true, preferredName: true, gender: true },
    }),
  ])
  const run = meet?.intrasquad
  if (!meet || !run) return null

  const swims = [...new Set(events.flatMap(entrySwims))]
  const known =
    before === "swims" ? { roster: [], bests: {}, legTimes: {} } : before && sameTimes(before, events, swimmers) ? before : null
  const [roster, bests, legTimes] = known
    ? [null, known.bests, known.legTimes]
    : await Promise.all([
        prisma.athlete.findMany({
          where: { seasons: { has: meet.season } },
          orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
          select: { id: true, firstName: true, lastName: true, preferredName: true, gender: true },
        }),
        // The whole roster's, so a swimmer being added has theirs to pick from.
        loadBests({ OR: [{ seasons: { has: meet.season } }, { id: { in: swimmers.map((s) => s.athleteId) } }] }, swims, meet.course),
        loadLegTimes(swimmers.map((s) => s.athleteId), events.filter((e) => e.isRelay).map((e) => e.event), meet.course),
      ])
  const athleteById = new Map(athletes.map((a) => [a.id, a]))
  const entriesBySwimmer = new Map<string, typeof entries>()
  for (const entry of entries) entriesBySwimmer.set(entry.swimmerId, [...(entriesBySwimmer.get(entry.swimmerId) ?? []), entry])

  // Final: the events in the heat sheet, numbered as they were when it was made. The others offered
  // stay stored, and are back if the heats are reopened.
  const inHeats = new Set(lanes.map((l) => l.eventId))
  const shown = run.heatSheetFinalAt
    ? events.filter((e) => inHeats.has(e.id)).map((e, i) => ({ ...e, number: i + 1 }))
    : events
  const shownIds = new Set(shown.map((e) => e.id))
  const rosterItems =
    roster?.map((a) => ({ athleteId: a.id, name: athletePreferredName(a), nameLastFirst: athletePreferredNameLastFirst(a), gender: a.gender })) ?? known!.roster
  // By last name, as the roster comes.
  const order = new Map(rosterItems.map((a, i) => [a.athleteId, i]))
  const state: IntrasquadState = {
    meetId: meet.id,
    version: run.version,
    timeZone: meet.timeZone,
    course: meet.course,
    scoreByGender: meet.scoreByGender,
    scoring: coerceScoringTable(meet.scoringTable) ?? {
      individual: DEFAULT_INDIVIDUAL_POINTS,
      relay: DEFAULT_RELAY_POINTS,
    },
    settings: {
      lanes: run.lanes,
      splits: run.splits,
      phoneTiming: run.phoneTiming,
      teamOne: run.teamOne,
      teamTwo: run.teamTwo,
      signupsOpen: run.signupsOpen,
      signupClosesAt: run.signupClosesAt?.toISOString() ?? null,
      maxEvents: run.maxEvents,
      maxRelays: run.maxRelays,
    },
    eventsOrdered: run.eventsOrderedAt != null,
    heatSheetFinal: run.heatSheetFinalAt != null,
    events: shown.map((e) => ({
      id: e.id,
      number: run.heatSheetFinalAt ? e.number : 0,
      event: e.event,
      gender: e.gender,
      isRelay: e.isRelay,
      posted: e.postedAt != null,
      breakMinutes: e.breakMinutes,
    })),
    swimmers: swimmers
      .flatMap((s) => {
        const athlete = athleteById.get(s.athleteId)
        return athlete ? [{ ...s, athlete }] : []
      })
      .map((s) => ({
        id: s.id,
        athleteId: s.athleteId,
        name: athletePreferredName(s.athlete),
        gender: s.athlete.gender,
        team: s.team === 1 || s.team === 2 ? (s.team as 1 | 2) : null,
        teamLocked: s.teamLocked,
        scratched: s.scratched,
        entries: (entriesBySwimmer.get(s.id) ?? []).filter((e) => shownIds.has(e.eventId)).map(({ eventId, seedMs, coachSeedMs, legMs, scratched }) => ({ eventId, seedMs, coachSeedMs, legMs, scratched })),
      }))
      .sort((a, b) => (order.get(a.athleteId) ?? Infinity) - (order.get(b.athleteId) ?? Infinity) || a.name.localeCompare(b.name)),
    relays: relays.map(({ id, eventId, team, letter, legs, customMs, seedMs }) => ({ id, eventId, team: team as 1 | 2, letter, legs, customMs, seedMs })),
    lanes: lanes.map(({ eventId, heat, lane, athleteId, relayId, watchMs, splitMs, status, staffSet }) => ({
      eventId,
      heat,
      lane,
      athleteId,
      relayId,
      watchMs,
      splitMs,
      status: status as IntrasquadLaneItem["status"],
      staffSet,
    })),
    roster: rosterItems,
    bests,
    legTimes,
  }
  return numberEvents(state)
}
