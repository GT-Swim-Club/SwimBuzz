import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { formatTime } from "@/lib/utils"
import { normalizeSwimDate } from "@/lib/swim/swim-dedup"
import { buildRelaySheetEntries, leadoffEventFromRelay, leadoffSwimTags } from "@/lib/meet/relay-results"
import { syncMeetRelaySplitSwims } from "@/lib/meet/relay-split-sync"
import type { EventOrderRow } from "@/lib/meet/meet-event-order"
import type { MeetResultEntry, ResultSplit, SheetEntry, SheetSummary } from "@/lib/meet/meet-sheet-summary"
import { loadIntrasquadState } from "./load"
import { toDateInput } from "@/lib/date-input"
import { intrasquadEventName, type IntrasquadEventItem, type IntrasquadState, type TeamStanding } from "@swimbuzz/shared"
import {
  eventEntries,
  eventLanes,
  eventResults,
  heatCount,
  type LaneRow,
  postedTotals,
  seedRanks,
  splitDistances,
  splitIntervals,
  swumEvents,
  teamName,
} from "@swimbuzz/shared/intrasquad"

export const INTRASQUAD_SWIM_SOURCE = "intrasquad"

/**
 * The meet's order of events: a women's and a men's event of one name, back to back, share a row.
 * A break goes with the event before it.
 */
export function eventOrderRows(events: IntrasquadEventItem[]): EventOrderRow[] {
  const rows: EventOrderRow[] = []
  events.forEach((e, i) => {
    const last = rows[rows.length - 1]
    let row = last
    if (last?.event === e.event && !last.breakMinutes && e.gender === "M" && last.men == null) last.men = e.number
    else if (last?.event === e.event && !last.breakMinutes && e.gender === "F" && last.women == null) last.women = e.number
    else {
      // Named, as the women's or men's relay may be in the order too.
      const event = e.isRelay && e.gender === "X" ? intrasquadEventName(e) : e.event
      row = { event, women: e.gender === "M" ? null : e.number, men: e.gender === "F" ? null : e.number }
      rows.push(row)
    }
    // None after the last event.
    if (e.breakMinutes && i < events.length - 1) row.breakMinutes = e.breakMinutes
  })
  return rows
}

function standings(state: IntrasquadState, [one, two]: [number, number]): TeamStanding[] {
  if (one === 0 && two === 0) return []
  const rows = [
    { team: state.settings.teamOne, points: one },
    { team: state.settings.teamTwo, points: two },
  ].sort((a, b) => b.points - a.points)
  return rows.map((row, i) => ({ ...row, place: one === two ? 1 : i + 1, ours: true }))
}

type WantedSwim = {
  athleteId: string
  event: string
  timeMs: number
  tags: string
  place: number | null
  points: number | null
}

/** Make the meet's swims from this intrasquad exactly `wanted`, keeping the rows (and links to them) that still apply. */
async function replaceSwims(meet: { id: string; name: string; course: IntrasquadState["course"]; date: Date }, wanted: WantedSwim[]) {
  const existing = await prisma.swim.findMany({ where: { meetId: meet.id, source: INTRASQUAD_SWIM_SOURCE } })
  const key = (s: { athleteId: string; event: string; tags: string }) => `${s.athleteId}|${s.event}|${s.tags}`
  const have = new Map(existing.map((s) => [key(s), s]))
  const writes: Prisma.PrismaPromise<unknown>[] = []
  const created: Prisma.SwimCreateManyInput[] = []
  for (const swim of wanted) {
    const found = have.get(key(swim))
    have.delete(key(swim))
    const data = { timeMs: swim.timeMs, place: swim.place, points: swim.points, date: meet.date, course: meet.course as never, meet: meet.name }
    if (!found) {
      created.push({ ...swim, ...data, meetId: meet.id, source: INTRASQUAD_SWIM_SOURCE })
    } else if (
      found.timeMs !== swim.timeMs ||
      found.place !== swim.place ||
      found.points !== swim.points ||
      found.course !== meet.course ||
      found.meet !== meet.name ||
      found.date.getTime() !== meet.date.getTime()
    ) {
      writes.push(prisma.swim.update({ where: { id: found.id }, data }))
    }
  }
  if (have.size > 0) writes.unshift(prisma.swim.deleteMany({ where: { id: { in: [...have.values()].map((s) => s.id) } } }))
  if (created.length > 0) writes.push(prisma.swim.createMany({ data: created }))
  if (writes.length > 0) await prisma.$transaction(writes)
}

/**
 * Write the intrasquad onto its meet in the shape an import leaves, so the meet page, highlights,
 * PBs and records need nothing special: the order of events always, heats and teams once the heat
 * sheet is final, and results for posted events. Safe to run any time; `results` also rewrites (or
 * clears) the results.
 */
export async function syncIntrasquadMeet(state: IntrasquadState, { results = false } = {}): Promise<void> {
  const { meetId } = state
  const [meet, athletes] = await Promise.all([
    prisma.meet.findUnique({ where: { id: meetId }, select: { id: true, name: true, startsAt: true, timeZone: true, course: true } }),
    prisma.athlete.findMany({
      where: { id: { in: [...state.swimmers.map((s) => s.athleteId), ...state.relays.flatMap((r) => r.legs)] } },
      select: { id: true, firstName: true, lastName: true, preferredName: true, gender: true },
    }),
  ])
  if (!meet) return
  const names = new Map(athletes.map((a) => [a.id, `${a.lastName}, ${a.firstName}`]))
  const swum = swumEvents(state)
  const events = swum.map((event) => {
    const rows = eventLanes(state, event)
    return { event, rows, heats: heatCount(state, event, rows), ranks: seedRanks(eventEntries(state, event)) }
  })
  type EventRows = (typeof events)[number]

  const relayEntry = ({ event, heats, ranks }: EventRows, row: LaneRow, legTimes: number[] | null): SheetEntry => {
    const relay = row.entry.relay!
    const [entry] = buildRelaySheetEntries(
      {
        event: event.event,
        relayLetter: row.entry.name,
        gender: event.gender,
        legs: relay.legs.map((athleteId, i) => ({
          leg: i + 1,
          athleteId,
          ...(legTimes ? { splitTime: formatTime(legTimes[i]) } : {}),
        })),
        seedTime: formatTime(relay.seedMs),
        manual: false,
      },
      athletes
    )
    return { ...entry, eventNumber: event.number, heat: row.heat, heatTotal: heats, lane: row.lane, seedRank: ranks.get(row.entry.key) }
  }

  const data: Prisma.MeetUpdateInput = {
    eventOrder:
      state.eventsOrdered && swum.length > 0
        ? ({ sessions: [{ label: "Order of Events", rows: eventOrderRows(swum) }] } as Prisma.InputJsonValue)
        : Prisma.DbNull,
  }

  if (state.heatSheetFinal) {
    const heatSheet: SheetSummary = {
      sheetType: "heat",
      course: state.course,
      entries: events.flatMap((e) =>
        e.rows.map((row): SheetEntry => {
          if (row.entry.relay) return relayEntry(e, row, null)
          return {
            athleteId: row.entry.key,
            athleteName: names.get(row.entry.key) ?? row.entry.name,
            event: e.event.event,
            eventNumber: e.event.number,
            entryType: "individual",
            seedTime: formatTime(row.entry.seedMs),
            seedRank: e.ranks.get(row.entry.key),
            heat: row.heat,
            heatTotal: e.heats,
            lane: row.lane,
          }
        })
      ),
      resultsInProgress: state.events.some((e) => !e.posted),
      eventHeats: Object.fromEntries(events.map((e) => [String(e.event.number), e.heats])),
    }
    data.heatSheetSummary = heatSheet as unknown as Prisma.InputJsonValue
    const teams = Object.fromEntries(
      state.swimmers.flatMap((s) => (s.team ? [[s.athleteId, teamName(state, s.team)!]] : []))
    )
    data.resultTeams = new Set(Object.values(teams)).size > 1 ? teams : Prisma.DbNull
  } else {
    data.heatSheetSummary = Prisma.DbNull
    data.resultTeams = Prisma.DbNull
  }

  if (!results) {
    await prisma.meet.update({ where: { id: meetId }, data })
    return
  }

  const swims: WantedSwim[] = []
  const relayResults: SheetEntry[] = []
  const statuses: MeetResultEntry[] = []
  for (const e of events) {
    if (!e.event.posted) continue
    const placed = eventResults(state, e.event, e.rows)
    const marks = splitDistances(e.event.event, e.event.isRelay)
    for (const row of e.rows) {
      const result = placed.get(row.entry.key)
      const intervals = splitIntervals(row.splitMs, row.timeMs, marks.length)
      if (row.entry.relay) {
        if (row.timeMs == null && !row.status) continue
        relayResults.push({
          ...relayEntry(e, row, intervals),
          ...(row.timeMs != null
            ? { resultTime: formatTime(row.timeMs), resultPlace: result?.place, resultPoints: result?.points }
            : { resultStatus: row.status! }),
        })
        const leadoff = leadoffEventFromRelay(e.event.event)
        if (intervals && leadoff) {
          swims.push({
            athleteId: row.entry.relay.legs[0],
            event: leadoff,
            timeMs: intervals[0],
            tags: leadoffSwimTags(e.event.event, "", e.event.gender),
            place: null,
            points: null,
          })
        }
        continue
      }
      const base = {
        athleteId: row.entry.key,
        athleteName: names.get(row.entry.key) ?? row.entry.name,
        event: e.event.event,
        seedTime: formatTime(row.entry.seedMs),
      }
      if (row.timeMs == null) {
        if (row.status) statuses.push({ ...base, resultStatus: row.status })
        continue
      }
      swims.push({
        athleteId: row.entry.key,
        event: e.event.event,
        timeMs: row.timeMs,
        tags: "",
        place: result?.place ?? null,
        points: result?.points ?? null,
      })
      if (intervals) {
        const splits: ResultSplit[] = intervals.map((ms, i) => ({ distance: (i + 1) * 50, splitTime: formatTime(ms) }))
        statuses.push({ ...base, splits })
      }
    }
  }

  const totals = postedTotals(state)
  const combined = standings(state, totals.combined)
  data.relayResultsSummary =
    relayResults.length > 0 ? ({ entries: relayResults } as unknown as Prisma.InputJsonValue) : Prisma.DbNull
  data.resultStatusesSummary =
    statuses.length > 0 ? ({ entries: statuses } as unknown as Prisma.InputJsonValue) : Prisma.DbNull
  data.teamScores =
    combined.length > 0
      ? ({
          source: "computed",
          importedAt: new Date().toISOString(),
          women: standings(state, totals.women),
          men: standings(state, totals.men),
          combined,
        } as Prisma.InputJsonValue)
      : Prisma.DbNull

  const date = normalizeSwimDate(toDateInput(meet.startsAt, meet.timeZone))
  await replaceSwims({ id: meet.id, name: meet.name, course: meet.course, date }, swims)
  await prisma.meet.update({ where: { id: meetId }, data })
  // Only relays with splits have legs to turn into swims (or did, before a correction).
  if (state.settings.splits) await syncMeetRelaySplitSwims(meetId)
}

/**
 * Sync, and again for as long as the meet keeps changing underneath: two syncs at once could
 * otherwise leave the older one's results on the page.
 */
export async function syncUntilCurrent(state: IntrasquadState, options: { results?: boolean } = {}): Promise<void> {
  let current = state
  for (let i = 0; i < 5; i++) {
    await syncIntrasquadMeet(current, options)
    const run = await prisma.intrasquad.findUnique({ where: { meetId: state.meetId }, select: { version: true } })
    if (!run || run.version <= current.version) return
    const next = await loadIntrasquadState(state.meetId, "swims")
    if (!next) return
    current = next
  }
}
