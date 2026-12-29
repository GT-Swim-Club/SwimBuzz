import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { canonicalizeStrokeEvent } from "@/lib/swim/swim-parse"
import { runAfterResponse } from "@/lib/notifications/after-response"
import { notifyMeetRosterOfInfoDrops } from "@/lib/meet/meet-roster-notify"
import { syncTeamRecordsSafely } from "@/lib/records/record-sync"
import { intrasquadEventName, isIntrasquadRelay } from "@swimbuzz/shared"
import type { IntrasquadCommand, IntrasquadEventPick, IntrasquadLaneItem, IntrasquadState } from "@swimbuzz/shared"
import { parseLegMs, validTime } from "./leg-times"
import { loadIntrasquadState } from "./load"
import { notifyEntryTimeChanged } from "./notify"
import { assertTeamNames, parseSettings, sameLanes } from "./settings"
import { eventOrderRows, syncUntilCurrent } from "./sync"
import { lockEvent, postIfSettled, scratchedFrom } from "./watches"
import {
  balanceRelays,
  balanceSwimmers,
  balanceTeams,
  eventEntries,
  eventLanes,
  indexState,
  IntrasquadError,
  lanesFromCenter,
  MAX_WATCHES,
  movedLanes,
  orderForRest,
  newOrderInput,
  planEvents,
  relaySetsLost,
  relaySetsWith,
  relaysLocked,
  reorderEvents,
  swumEvents,
  teamLanes,
  type EventChange,
} from "@swimbuzz/shared/intrasquad"

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"

type Context = { state: IntrasquadState; intrasquadId: string; userId: string }

function eventOf(state: IntrasquadState, id: string) {
  const event = state.events.find((e) => e.id === id)
  if (!event) throw new IntrasquadError("Event not found", 404)
  return event
}

function assertOpen(state: IntrasquadState) {
  if (state.heatSheetFinal) throw new IntrasquadError("The meet program is final")
}

/** Placed lanes are seeded again from the entries. Only before the heat sheet is final. */
const reseed = (where: Prisma.IntrasquadLaneWhereInput) => prisma.intrasquadLane.deleteMany({ where })

const laneData = (row: IntrasquadLaneItem) => ({
  eventId: row.eventId,
  heat: row.heat,
  lane: row.lane,
  athleteId: row.athleteId,
  relayId: row.relayId,
  watchMs: row.watchMs,
  splitMs: row.splitMs,
  status: row.status,
  staffSet: row.staffSet,
})

/** An event as a request names it, checked. */
function eventPick({ event: raw, gender }: IntrasquadEventPick): IntrasquadEventPick {
  const event = canonicalizeStrokeEvent(String(raw ?? ""))
  if (!/^\d+ \S/.test(event) || !["F", "M", "X"].includes(gender)) throw new IntrasquadError("Choose an event")
  return { event, gender }
}

async function setEvents({ state, intrasquadId }: Context, change: EventChange) {
  assertOpen(state)
  const { removed, added, order, movesTo } = planEvents(state, { add: change.add.map(eventPick), remove: change.remove })
  await prisma.$transaction(
    async (tx) => {
      const created = await tx.intrasquadEvent.createManyAndReturn({
        data: added.map((pick, i) => ({
          ...pick,
          intrasquadId,
          isRelay: isIntrasquadRelay(pick.event),
          number: state.events.length + i + 1,
        })),
        select: { id: true, event: true, gender: true },
      })
      const idOf = (pick: IntrasquadEventPick) => created.find((e) => e.event === pick.event && e.gender === pick.gender)!.id
      for (const event of removed) {
        for (const gender of ["F", "M"] as const) {
          const to = movesTo(event, gender)
          if (!to) continue
          await tx.intrasquadEntry.updateMany({
            where: { eventId: event.id, swimmer: { athlete: { gender } } },
            data: { eventId: idOf(to) },
          })
        }
      }
      await tx.intrasquadEvent.deleteMany({ where: { id: { in: removed.map((e) => e.id) } } })
      await renumber(order.map((e) => ("id" in e ? e.id : idOf(e))), tx)
    },
    { timeout: 20_000 }
  )
}

async function renumber(ids: string[], db: Prisma.TransactionClient = prisma) {
  if (ids.length === 0) return
  // One query however many events there are.
  await db.$executeRaw`
    UPDATE "IntrasquadEvent" AS e SET "number" = o.position::int
    FROM unnest(${ids}::text[]) WITH ORDINALITY AS o(id, position)
    WHERE e.id = o.id`
}

/** An empty lane for a late entry: in the slowest heat with room, on their own team's side when there is one. */
function emptyLane(state: IntrasquadState, eventId: string, team: number | null) {
  const taken = new Set(state.lanes.filter((l) => l.eventId === eventId).map((l) => `${l.heat}-${l.lane}`))
  const heats = Math.max(0, ...state.lanes.filter((l) => l.eventId === eventId).map((l) => l.heat))
  const center = lanesFromCenter(state.settings.lanes)
  const own = team == null ? center : center.filter((lane) => teamLanes(state.settings.lanes, team).includes(lane))
  for (const lanes of [own, center]) {
    for (let heat = 1; heat <= heats; heat++) {
      const lane = lanes.find((l) => !taken.has(`${heat}-${l}`))
      if (lane != null) return { heat, lane }
    }
  }
  return null
}

async function saveSwimmer(ctx: Context, command: Extract<IntrasquadCommand, { type: "saveSwimmer" }>) {
  const { state, intrasquadId } = ctx
  const athlete = state.roster.find((a) => a.athleteId === command.athleteId)
  if (!athlete) throw new IntrasquadError("Not on this season's roster")
  const current = state.swimmers.find((s) => s.athleteId === command.athleteId)
  const before = new Map(current?.entries.map((e) => [e.eventId, e]))
  const wanted = new Map(command.entries.map((e) => [e.eventId, e.seedMs]))
  const legMs = new Map(command.entries.map((e) => [e.eventId, parseLegMs(eventOf(state, e.eventId), e.legMs)]))
  for (const [eventId, seedMs] of wanted) {
    const event = eventOf(state, eventId)
    if (event.gender !== "X" && event.gender !== athlete.gender) throw new IntrasquadError("That event is for the other gender")
    if (!event.isRelay && !validTime(seedMs)) throw new IntrasquadError(`Enter a time for ${event.event}`)
  }
  const removed = [...before.keys()].filter((id) => !wanted.has(id))
  const added = [...wanted.keys()].filter((id) => !before.has(id))
  if (state.heatSheetFinal && removed.length > 0) throw new IntrasquadError("The meet program is final. Scratch them instead.")

  const lateLanes = state.heatSheetFinal
    ? added
        .filter((id) => !eventOf(state, id).isRelay)
        .map((eventId) => {
          const spot = emptyLane(state, eventId, current?.team ?? null)
          if (!spot) throw new IntrasquadError(`No empty lane in ${eventOf(state, eventId).event}`)
          return { eventId, ...spot, athleteId: command.athleteId }
        })
    : []

  const lostRelays = relaySetsLost(state, command.athleteId, removed)
  const changed: { event: string; seedMs: number }[] = []
  await prisma.$transaction(async (tx) => {
    const swimmer = await tx.intrasquadSwimmer.upsert({
      where: { intrasquadId_athleteId: { intrasquadId, athleteId: command.athleteId } },
      create: { intrasquadId, athleteId: command.athleteId },
      update: {},
    })
    await tx.intrasquadEntry.deleteMany({ where: { swimmerId: swimmer.id, eventId: { in: removed } } })
    if (lostRelays.length > 0) await tx.intrasquadRelay.deleteMany({ where: { OR: lostRelays } })
    await tx.intrasquadEntry.createMany({
      data: added.map((eventId) => ({
        swimmerId: swimmer.id,
        eventId,
        coachSeedMs: eventOf(state, eventId).isRelay ? null : wanted.get(eventId),
        legMs: legMs.get(eventId) ?? [],
      })),
      skipDuplicates: true,
    })
    for (const [eventId, seedMs] of wanted) {
      const entry = before.get(eventId)
      const event = eventOf(state, eventId)
      const legs = legMs.get(eventId)
      if (entry && legs && legs.join() !== entry.legMs.join()) {
        await tx.intrasquadEntry.update({ where: { swimmerId_eventId: { swimmerId: swimmer.id, eventId } }, data: { legMs: legs } })
      }
      if (!entry || event.isRelay || (entry.coachSeedMs ?? entry.seedMs) === seedMs) continue
      await tx.intrasquadEntry.update({
        where: { swimmerId_eventId: { swimmerId: swimmer.id, eventId } },
        // Back to the swimmer's own time: theirs to change again.
        data: { coachSeedMs: entry.seedMs === seedMs ? null : seedMs },
      })
      changed.push({ event: event.event, seedMs: seedMs! })
    }
    if (lateLanes.length > 0) await tx.intrasquadLane.createMany({ data: lateLanes })
  }, { timeout: 20_000 })
  if (!state.heatSheetFinal) await reseed({ eventId: { in: [...removed, ...wanted.keys()] } })
  if (changed.length > 0) notifyEntryTimeChanged({ meetId: state.meetId, athleteId: command.athleteId, changed, byUserId: ctx.userId })
}

/** `remake`: all the teams at once, so every relay is built again. */
async function setTeams({ state, intrasquadId }: Context, teams: { athleteId: string; team: 1 | 2 }[], remake = false) {
  if (teams.some((t) => t.team !== 1 && t.team !== 2)) throw new IntrasquadError("Choose a team")
  const moving = new Set(
    teams.filter((t) => state.swimmers.some((s) => s.athleteId === t.athleteId && s.team !== t.team)).map((t) => t.athleteId)
  )
  // A relay swims for one team, so one that loses a swimmer is built again.
  const relays = relaySetsWith(state.relays, moving)
  if (relays.length > 0 && state.heatSheetFinal) throw new IntrasquadError("They're on a relay for their current team")
  await prisma.$transaction([
    ...(relays.length > 0
      ? [prisma.intrasquadRelay.deleteMany({ where: { event: { intrasquadId }, ...(remake ? {} : { OR: relays }) } })]
      : []),
    ...([1, 2] as const).flatMap((team) => {
      const ids = teams.filter((t) => t.team === team).map((t) => t.athleteId)
      return ids.length > 0
        ? [prisma.intrasquadSwimmer.updateMany({ where: { intrasquadId, athleteId: { in: ids } }, data: { team } })]
        : []
    }),
    ...(state.heatSheetFinal ? [] : [reseed({ event: { intrasquadId } })]),
  ])
}

type RelaySet = Extract<IntrasquadCommand, { type: "saveRelays" }>["sets"][number]

function checkRelays(state: IntrasquadState, command: RelaySet) {
  const event = eventOf(state, command.eventId)
  if (!event.isRelay) throw new IntrasquadError("Not a relay")
  if (command.team !== 1 && command.team !== 2) throw new IntrasquadError("Choose a team")
  if (relaysLocked(state, event, command.team)) {
    throw new IntrasquadError(event.posted ? "This event's results are posted" : "The meet program is final")
  }
  const { swimmers, names } = indexState(state)
  const used = new Set<string>()
  for (const relay of command.relays) {
    if (relay.legs.length !== 4) throw new IntrasquadError("Fill all four legs")
    // 0 is a relay still waiting for a time; the heat sheet needs one.
    if (!validTime(relay.seedMs) && (relay.seedMs !== 0 || state.heatSheetFinal)) throw new IntrasquadError("Enter a time for every leg")
    if (relay.customMs?.some((ms) => ms !== 0 && !validTime(ms))) throw new IntrasquadError("Check the leg times")
    for (const id of relay.legs) {
      const swimmer = swimmers.get(id)
      if (!swimmer || swimmer.scratched || swimmer.team !== command.team) {
        throw new IntrasquadError(`${names.get(id) ?? "A swimmer"} isn't on this team`)
      }
      if (event.gender !== "X" && swimmer.gender !== event.gender) throw new IntrasquadError(`${swimmer.name} can't swim this relay`)
      if (used.has(id)) throw new IntrasquadError(`${swimmer.name} is on it twice`)
      used.add(id)
    }
  }
  const current = state.relays.filter((r) => r.eventId === event.id && r.team === command.team)
  // After a scratch only who swims can change: the relays keep their lanes.
  if (state.heatSheetFinal && current.length !== command.relays.length) throw new IntrasquadError("The meet program is final")
}

async function saveRelays({ state }: Context, { sets }: Extract<IntrasquadCommand, { type: "saveRelays" }>) {
  for (const set of sets) checkRelays(state, set)
  if (!state.heatSheetFinal) {
    // Written whole: a query each however many relays there are.
    await prisma.$transaction([
      prisma.intrasquadRelay.deleteMany({ where: { OR: sets.map(({ eventId, team }) => ({ eventId, team })) } }),
      prisma.intrasquadRelay.createMany({
        data: sets.flatMap(({ eventId, team, relays }) =>
          relays.map(({ legs, seedMs, customMs = [] }, i) => ({ eventId, team, letter: LETTERS[i], legs, customMs, seedMs }))
        ),
      }),
      reseed({ eventId: { in: sets.map((set) => set.eventId) } }),
    ])
    return
  }
  // Their lanes hold on to them, so they're changed in place.
  await prisma.$transaction(
    sets.flatMap(({ eventId, team, relays }) =>
      relays.map(({ legs, seedMs, customMs = [] }, i) =>
        prisma.intrasquadRelay.update({
          where: { eventId_team_letter: { eventId, team, letter: LETTERS[i] } },
          data: { legs, customMs, seedMs },
        })
      )
    )
  )
}

async function moveLane({ state }: Context, command: Extract<IntrasquadCommand, { type: "moveLane" }>) {
  const lanes = movedLanes(state, command)
  await prisma.$transaction([
    prisma.intrasquadLane.deleteMany({ where: { eventId: command.eventId } }),
    prisma.intrasquadLane.createMany({ data: lanes.map(laneData) }),
  ])
}

async function finalizeHeats({ state, intrasquadId }: Context, final: boolean) {
  if (final === state.heatSheetFinal) return
  if (!final) {
    if (state.lanes.some((l) => l.watchMs.length > 0 || l.status)) throw new IntrasquadError("Times are already in")
    await prisma.intrasquad.update({ where: { id: intrasquadId }, data: { heatSheetFinalAt: null } })
    return
  }
  if (!state.eventsOrdered) throw new IntrasquadError("Make the event order first")
  const events = swumEvents(state)
  const unbuilt = events.find((e) => eventLanes(state, e).length === 0)
  if (unbuilt) throw new IntrasquadError(`Build relays for the ${intrasquadEventName(unbuilt)}, or remove it`)
  for (const event of events) {
    const untimed = eventEntries(state, event).find((e) => e.relay?.seedMs === 0)
    if (untimed) throw new IntrasquadError(`Enter a time for ${untimed.name} in the ${intrasquadEventName(event)}`)
  }
  const lanes = events.flatMap((e) => eventLanes(state, e))
  if (lanes.length === 0) throw new IntrasquadError("No entries yet")
  await prisma.$transaction([
    prisma.intrasquadLane.deleteMany({ where: { event: { intrasquadId } } }),
    prisma.intrasquadLane.createMany({ data: lanes.map(laneData) }),
    prisma.intrasquad.update({ where: { id: intrasquadId }, data: { heatSheetFinalAt: new Date(), signupsOpen: false } }),
  ])
}

/** Staff's times for some lanes of a heat, which stand over their timers'. True when they completed the event and it posted. */
async function saveTimes({ state, intrasquadId }: Context, command: Extract<IntrasquadCommand, { type: "saveTimes" }>) {
  if (!state.heatSheetFinal) throw new IntrasquadError("Finalize the program first")
  const event = eventOf(state, command.eventId)
  const sent = new Map(command.lanes.map((l) => [l.lane, l]))
  const rows = state.lanes
    .filter((l) => l.eventId === event.id && l.heat === command.heat && sent.has(l.lane))
    .map((row) => {
      const { watchMs, splitMs, status } = sent.get(row.lane)!
      if (![...watchMs, ...splitMs].every(validTime) || watchMs.length > MAX_WATCHES) throw new IntrasquadError(`Check lane ${row.lane}'s times`)
      return laneData({
        ...row,
        watchMs,
        splitMs,
        status: status === "NS" || status === "DQ" ? status : null,
        staffSet: watchMs.length > 0 || Boolean(status),
      })
    })
  const where = { eventId: event.id, heat: command.heat }
  const { phoneTiming } = state.settings
  const scratched = phoneTiming ? await scratchedFrom(intrasquadId, event.id) : null
  return prisma.$transaction(
    async (tx) => {
      const { postedAt, held } = await lockEvent(tx, event.id)
      // The heat written whole, in two queries rather than one per lane.
      await tx.intrasquadLane.deleteMany({ where: { ...where, lane: { in: rows.map((r) => r.lane) } } })
      await tx.intrasquadLane.createMany({ data: rows })
      // Emptied: back to its timers, from scratch.
      await tx.intrasquadWatch.deleteMany({ where: { ...where, lane: { in: rows.filter((r) => !r.staffSet).map((r) => r.lane) } } })
      if (!scratched || postedAt || held) return false
      return postIfSettled(tx, event.id, await tx.intrasquadLane.findMany({ where: { eventId: event.id } }), scratched)
    },
    { timeout: 20_000 }
  )
}

const pageOrder = (state: IntrasquadState) => (state.eventsOrdered ? JSON.stringify(eventOrderRows(swumEvents(state))) : null)

/**
 * Carry out one staff command and return the meet as it now stands. What the meet page shows is
 * rewritten to match, results included when posted ones could have changed.
 */
export async function runIntrasquadCommand(meetId: string, command: IntrasquadCommand, userId: string): Promise<IntrasquadState> {
  const [state, run] = await Promise.all([
    loadIntrasquadState(meetId),
    prisma.intrasquad.findUnique({ where: { meetId }, select: { id: true, meet: { select: { name: true } } } }),
  ])
  if (!state || !run) throw new IntrasquadError("Not an intrasquad", 404)
  const intrasquadId = run.id
  const ctx: Context = { state, intrasquadId, userId }
  const anyPosted = state.events.some((e) => e.posted)
  let results = anyPosted
  // A first event going up is news to the roster.
  let posted = false
  // Until the events have an order, nothing of the meet shows on its page.
  let visible = state.eventsOrdered

  switch (command.type) {
    case "settings": {
      const input = command as unknown as Record<string, unknown>
      const data: Prisma.IntrasquadUpdateInput = parseSettings(input)
      assertTeamNames((data.teamOne as string) ?? state.settings.teamOne, (data.teamTwo as string) ?? state.settings.teamTwo)
      if (data.lanes != null && !sameLanes(data.lanes as number[], state.settings.lanes)) {
        assertOpen(state)
        await reseed({ event: { intrasquadId } })
      }
      if ("signupsOpen" in input) {
        if (input.signupsOpen === true) assertOpen(state)
        data.signupsOpen = input.signupsOpen === true
        // More sign-ups can put anyone's swims together, so the order is made again afterwards.
        if (input.signupsOpen === true) data.eventsOrderedAt = null
      }
      if ("signupClosesAt" in input) {
        const closes = typeof input.signupClosesAt === "string" ? new Date(input.signupClosesAt) : null
        if (closes && Number.isNaN(closes.getTime())) throw new IntrasquadError("Check the closing time")
        data.signupClosesAt = closes
      }
      for (const key of ["maxEvents", "maxRelays"] as const) {
        if (!(key in input)) continue
        const value = input[key]
        if (value !== null && !(typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 50)) {
          throw new IntrasquadError("Check the event limits")
        }
        data[key] = value as number | null
      }
      await prisma.intrasquad.update({ where: { id: intrasquadId }, data })
      break
    }
    case "setEvents":
      if (!Array.isArray(command.add) || !Array.isArray(command.remove)) throw new IntrasquadError("Choose an event")
      await setEvents(ctx, command)
      break
    case "addEvents":
      await setEvents(ctx, { add: command.events, remove: [] })
      break
    case "removeEvent":
      await setEvents(ctx, { add: [], remove: [eventOf(state, command.eventId)] })
      break
    case "makeOrder": {
      assertOpen(state)
      const events = newOrderInput(state)
      if (events.length === 0) throw new IntrasquadError("No entries yet")
      const order = orderForRest(events)
      const placed = new Set(order)
      await renumber([...order, ...state.events.filter((e) => !placed.has(e.id)).map((e) => e.id)])
      await prisma.$transaction([
        prisma.intrasquadEvent.updateMany({ where: { intrasquadId, breakMinutes: { not: null } }, data: { breakMinutes: null } }),
        prisma.intrasquad.update({ where: { id: intrasquadId }, data: { eventsOrderedAt: new Date(), signupsOpen: false } }),
      ])
      visible = true
      break
    }
    case "setBreak": {
      const event = eventOf(state, command.eventId)
      const { minutes } = command
      if (minutes !== null && !(Number.isInteger(minutes) && minutes >= 0 && minutes <= 60)) throw new IntrasquadError("Check the break")
      await prisma.intrasquadEvent.update({ where: { id: event.id }, data: { breakMinutes: minutes } })
      break
    }
    case "orderEvents": {
      assertOpen(state)
      const ids = new Set(command.eventIds)
      if (ids.size !== state.events.length || !state.events.every((e) => ids.has(e.id))) {
        throw new IntrasquadError("The events changed. Try again.", 409)
      }
      const changed = reorderEvents(state.events, command.eventIds).filter((e) => !state.events.includes(e))
      await prisma.$transaction(async (tx) => {
        await renumber(command.eventIds, tx)
        for (const breakMinutes of new Set(changed.map((e) => e.breakMinutes))) {
          const ids = changed.filter((e) => e.breakMinutes === breakMinutes).map((e) => e.id)
          await tx.intrasquadEvent.updateMany({ where: { id: { in: ids } }, data: { breakMinutes } })
        }
      })
      break
    }
    case "saveSwimmer":
      await saveSwimmer(ctx, command)
      break
    case "removeSwimmer": {
      assertOpen(state)
      await prisma.$transaction([
        prisma.intrasquadRelay.deleteMany({
          where: { event: { intrasquadId }, OR: relaySetsLost(state, command.athleteId, state.events.map((e) => e.id)) },
        }),
        prisma.intrasquadSwimmer.deleteMany({ where: { intrasquadId, athleteId: command.athleteId } }),
        reseed({ event: { intrasquadId } }),
      ])
      break
    }
    case "scratch": {
      const swimmer = state.swimmers.find((s) => s.athleteId === command.athleteId)
      if (!swimmer) throw new IntrasquadError("Swimmer not found", 404)
      if (command.eventId) {
        await prisma.intrasquadEntry.updateMany({
          where: { swimmerId: swimmer.id, eventId: command.eventId },
          data: { scratched: command.scratched },
        })
      } else {
        await prisma.intrasquadSwimmer.update({ where: { id: swimmer.id }, data: { scratched: command.scratched } })
      }
      // Before meet day their relays are built again; on it, the coach swaps someone in.
      if (command.scratched && !state.heatSheetFinal) {
        const from = command.eventId ? [command.eventId] : state.events.map((e) => e.id)
        await prisma.intrasquadRelay.deleteMany({
          where: { event: { intrasquadId }, OR: relaySetsLost(state, command.athleteId, from) },
        })
      }
      if (!state.heatSheetFinal) await reseed({ event: { intrasquadId } })
      break
    }
    case "balance": {
      assertOpen(state)
      const swimmers = balanceSwimmers(state)
      if (swimmers.length < 2) throw new IntrasquadError("No sign-ups yet")
      await setTeams(ctx, [...balanceTeams(swimmers, balanceRelays(state))].map(([athleteId, team]) => ({ athleteId, team })), true)
      break
    }
    case "clearTeams":
      assertOpen(state)
      await prisma.$transaction([
        prisma.intrasquadRelay.deleteMany({ where: { event: { intrasquadId } } }),
        prisma.intrasquadSwimmer.updateMany({ where: { intrasquadId }, data: { team: null, teamLocked: false } }),
        reseed({ event: { intrasquadId } }),
      ])
      break
    case "setTeams":
      await setTeams(ctx, command.teams)
      break
    case "lockTeam":
      await prisma.intrasquadSwimmer.updateMany({
        where: { intrasquadId, athleteId: command.athleteId },
        data: { teamLocked: command.locked === true },
      })
      visible = false
      break
    case "saveRelays":
      await saveRelays(ctx, command)
      break
    case "moveLane":
      await moveLane(ctx, command)
      break
    case "finalizeHeats":
      await finalizeHeats(ctx, command.final === true)
      visible = true
      break
    case "saveTimes":
      posted = await saveTimes(ctx, command)
      // Times show once their event is posted.
      visible = posted || eventOf(state, command.eventId).posted
      results ||= posted
      break
    case "postEvent": {
      const event = eventOf(state, command.eventId)
      const rows = eventLanes(state, event)
      if (command.posted && !rows.some((r) => r.timeMs != null || r.status)) throw new IntrasquadError("No times yet")
      await prisma.intrasquadEvent.update({
        where: { id: event.id },
        data: { postedAt: command.posted ? new Date() : null, held: !command.posted },
      })
      results = true
      posted = command.posted
      break
    }
    default:
      throw new IntrasquadError("Unknown action")
  }

  await prisma.intrasquad.update({ where: { id: intrasquadId }, data: { version: { increment: 1 } } })
  const next = (await loadIntrasquadState(meetId, state))!
  // Before the heat sheet is final the meet page only has the order of events.
  if (!state.heatSheetFinal && !next.heatSheetFinal && pageOrder(state) === pageOrder(next)) visible = false
  if (visible) await syncUntilCurrent(next, { results })
  if (visible && results) runAfterResponse("intrasquad records sync", syncTeamRecordsSafely)
  const drops = [
    ...(command.type === "finalizeHeats" && command.final && !state.heatSheetFinal ? (["heat_sheet"] as const) : []),
    // Once, with the first event: the rest show up on the same page.
    ...(posted && !anyPosted ? (["results"] as const) : []),
  ]
  notifyMeetRosterOfInfoDrops({ meetId, meetName: run.meet.name, drops: [...drops], excludeUserId: userId })
  return next
}
