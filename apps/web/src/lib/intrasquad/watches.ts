import type { IntrasquadLane, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { notifyMeetRosterOfInfoDrops } from "@/lib/meet/meet-roster-notify"
import { runAfterResponse } from "@/lib/notifications/after-response"
import { syncTeamRecordsSafely } from "@/lib/records/record-sync"
import {
  eventSettled,
  IntrasquadError,
  laneFromWatches,
  MAX_WATCHES,
  postedTotals,
  splitDistances,
  splitIntervals,
  timerSwims,
  type IntrasquadTiming,
  type WatchEntry,
} from "@swimbuzz/shared/intrasquad"
import { validTime } from "./leg-times"
import { loadIntrasquadState } from "./load"
import { syncUntilCurrent } from "./sync"

/** Times typed by timers on their phones. Anyone signed in can time any lane. */

type Tx = Prisma.TransactionClient


/** Hold an event until the transaction ends, so lanes finishing together can't miss each other's watches. */
export async function lockEvent(tx: Tx, eventId: string): Promise<{ postedAt: Date | null; held: boolean }> {
  const [event] = await tx.$queryRaw<{ postedAt: Date | null; held: boolean }[]>`
    SELECT "postedAt", "held" FROM "IntrasquadEvent" WHERE "id" = ${eventId} FOR UPDATE`
  if (!event) throw new IntrasquadError("Event not found", 404)
  return event
}

/** Whether timers have anything to do at a meet. */
export function timingIsOn(run: { phoneTiming: boolean; heatSheetFinalAt: Date | null } | null | undefined): boolean {
  return Boolean(run?.phoneTiming && run.heatSheetFinalAt)
}

/** What `timingIsNeeded` goes by, for an intrasquad's events. */
export const TIMED_EVENT_SELECT = { postedAt: true, _count: { select: { lanes: true } } } satisfies Prisma.IntrasquadEventSelect

/** Whether to send timers there: not once every event being swum has its results up. */
export function timingIsNeeded(
  run: (NonNullable<Parameters<typeof timingIsOn>[0]> & { events: { postedAt: Date | null; _count: { lanes: number } }[] }) | null
): boolean {
  return timingIsOn(run) && run!.events.some((e) => !e.postedAt && e._count.lanes > 0)
}

/** The athletes scratched from an event, or from the whole meet: their lanes are empty. */
export async function scratchedFrom(intrasquadId: string, eventId: string): Promise<Set<string>> {
  const swimmers = await prisma.intrasquadSwimmer.findMany({
    where: { intrasquadId, OR: [{ scratched: true }, { entries: { some: { eventId, scratched: true } } }] },
    select: { athleteId: true },
  })
  return new Set(swimmers.map((s) => s.athleteId))
}

/** Post an event timed on phones once every lane has a time. True when it was posted just now. */
export async function postIfSettled(
  tx: Tx,
  eventId: string,
  lanes: readonly IntrasquadLane[],
  scratched: ReadonlySet<string>
): Promise<boolean> {
  const swimming = lanes.filter((lane) => lane.relayId || (lane.athleteId && !scratched.has(lane.athleteId)))
  if (!eventSettled(swimming)) return false
  await tx.intrasquadEvent.update({ where: { id: eventId }, data: { postedAt: new Date() } })
  return true
}

function parseEntry(raw: unknown, marks: number): WatchEntry | null {
  if (raw === null) return null
  const { ms, splitMs, dq: marked } = (raw && typeof raw === "object" ? raw : {}) as { ms?: unknown; splitMs?: unknown; dq?: unknown }
  const dq = marked === true
  if (ms === null) return { ms: null, splitMs: [], dq }
  if (!validTime(ms)) throw new IntrasquadError("Check the time")
  const splits = Array.isArray(splitMs) ? splitMs : []
  if (splits.length > 0 && (!splits.every(validTime) || !splitIntervals(splits, ms, marks))) throw new IntrasquadError("Check the splits")
  return { ms, splitMs: splits, dq }
}

/** Save a timer's time for a lane, in place of their last one there; a null entry takes it back. */
export async function saveWatch(meetId: string, userId: string, raw: unknown): Promise<void> {
  const body = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const { eventId, heat, lane } = body
  if (typeof eventId !== "string" || !Number.isInteger(heat) || !Number.isInteger(lane) || !("entry" in body)) {
    throw new IntrasquadError("Check the time")
  }
  const spot = { eventId, heat: heat as number, lane: lane as number }
  const event = await prisma.intrasquadEvent.findFirst({
    where: { id: eventId, intrasquad: { meetId } },
    include: { intrasquad: { include: { meet: { select: { name: true } } } } },
  })
  if (!event) throw new IntrasquadError("Event not found", 404)
  const run = event.intrasquad
  if (!timingIsOn(run)) throw new IntrasquadError("This meet isn't being timed on phones", 403)
  const marks = run.splits ? splitDistances(event.event, event.isRelay).length : 0
  const entry = parseEntry(body.entry, marks)
  const scratched = await scratchedFrom(run.id, eventId)

  // As few queries as it takes: every other lane of the event waits on this.
  const saved = await prisma.$transaction(
    async (tx) => {
      const { postedAt, held } = await lockEvent(tx, eventId)
      const lanes = await tx.intrasquadLane.findMany({ where: { eventId } })
      const watches = await tx.intrasquadWatch.findMany({ where: spot, orderBy: [{ createdAt: "asc" }, { id: "asc" }] })
      const row = lanes.find((l) => l.heat === spot.heat && l.lane === spot.lane)
      if (!row || (row.athleteId && scratched.has(row.athleteId))) throw new IntrasquadError("That lane is empty")
      if (row.staffSet) throw new IntrasquadError("Staff entered this lane's time")
      const mine = watches.find((w) => w.userId === userId)
      if (!mine && !entry) return null
      // Once it's up, more watches still count, but a lane can't lose its only one.
      if (postedAt && !entry && watches.length === 1) throw new IntrasquadError("This event's results are posted")
      if (!mine && watches.length >= MAX_WATCHES) throw new IntrasquadError("This lane already has its times")

      if (!mine) await tx.intrasquadWatch.createMany({ data: { ...spot, userId, ...entry! } })
      else if (entry) await tx.intrasquadWatch.updateMany({ where: { id: mine.id }, data: entry })
      else await tx.intrasquadWatch.deleteMany({ where: { id: mine.id } })
      const now: WatchEntry[] = mine ? watches.flatMap((w) => (w !== mine ? [w] : entry ? [entry] : [])) : [...watches, entry!]
      const times = laneFromWatches(now, marks)
      await tx.intrasquadLane.updateMany({ where: { id: row.id }, data: times })
      await tx.intrasquad.updateMany({ where: { id: run.id }, data: { version: { increment: 1 } } })

      const posted =
        !postedAt && !held && (await postIfSettled(tx, eventId, lanes.map((l) => (l === row ? { ...l, ...times } : l)), scratched))
      const first = posted && (await tx.intrasquadEvent.count({ where: { intrasquadId: run.id, postedAt: { not: null } } })) === 1
      return { results: posted || postedAt != null, first, meetName: run.meet.name }
    },
    { timeout: 30_000, maxWait: 30_000 }
  )
  if (!saved?.results) return
  runAfterResponse("intrasquad results", async () => {
    const state = await loadIntrasquadState(meetId)
    if (!state) return
    await syncUntilCurrent(state, { results: true })
    await syncTeamRecordsSafely()
  })
  if (saved.first) notifyMeetRosterOfInfoDrops({ meetId, meetName: saved.meetName, drops: ["results"], excludeUserId: userId })
}

/** What a timer's screen shows, or null when it's no newer than `version`. */
export async function loadTiming(meetId: string, userId: string, version?: number): Promise<IntrasquadTiming | null> {
  const run = await prisma.intrasquad.findUnique({
    where: { meetId },
    select: { version: true, phoneTiming: true, heatSheetFinalAt: true },
  })
  if (!run) throw new IntrasquadError("Not found", 404)
  if (!timingIsOn(run)) throw new IntrasquadError("This meet isn't being timed yet", 403)
  if (version != null && run.version <= version) return null
  const [state, watches] = await Promise.all([
    loadIntrasquadState(meetId, "swims"),
    prisma.intrasquadWatch.findMany({ where: { event: { intrasquad: { meetId } } } }),
  ])
  if (!state) throw new IntrasquadError("Not found", 404)
  const at = (spot: { eventId: string; heat: number; lane: number }) => `${spot.eventId}/${spot.heat}/${spot.lane}`
  const byLane = new Map<string, typeof watches>()
  for (const watch of watches) byLane.set(at(watch), [...(byLane.get(at(watch)) ?? []), watch])
  return {
    // From before the rest was read, so a change since then is picked up next time.
    version: run.version,
    lanes: state.settings.lanes,
    teams: [state.settings.teamOne, state.settings.teamTwo],
    score: postedTotals(state).combined,
    ...timerSwims(state, (swim) => {
      const entered = byLane.get(at(swim)) ?? []
      const mine = entered.find((w) => w.userId === userId)
      return { entered: entered.length, mine: mine ? { ms: mine.ms, splitMs: mine.splitMs, dq: mine.dq } : null }
    }),
  }
}
