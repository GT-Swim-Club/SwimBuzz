import type { Intrasquad } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { compareIntrasquadEvents, type IntrasquadSignup } from "@swimbuzz/shared"
import { loadBests } from "./load"
import { IntrasquadError, relaySetsWith } from "@swimbuzz/shared/intrasquad"

type SignupWindow = Pick<Intrasquad, "signupsOpen" | "signupClosesAt" | "heatSheetFinalAt">

function signupsAreOpen(run: SignupWindow): boolean {
  return run.signupsOpen && !run.heatSheetFinalAt && (!run.signupClosesAt || run.signupClosesAt > new Date())
}

/** Whether to link this viewer to the sign-up page: they swim, and it's open or holds what they entered. */
export async function loadSignupStatus(
  meet: { season: string; intrasquad: (SignupWindow & { id: string }) | null },
  userId: string
): Promise<{ signedUp: boolean } | null> {
  const run = meet.intrasquad
  if (!run || run.heatSheetFinalAt) return null
  const athlete = await prisma.athlete.findFirst({
    where: { userId, seasons: { has: meet.season } },
    select: { intrasquadSwimmers: { where: { intrasquadId: run.id }, select: { id: true } } },
  })
  if (!athlete) return null
  const signedUp = athlete.intrasquadSwimmers.length > 0
  return signedUp || signupsAreOpen(run) ? { signedUp } : null
}

async function loadContext(meetId: string, userId: string) {
  const [meet, athlete] = await Promise.all([
    prisma.meet.findUnique({
      where: { id: meetId },
      select: {
        id: true,
        season: true,
        course: true,
        timeZone: true,
        intrasquad: { include: { events: { orderBy: { number: "asc" } } } },
      },
    }),
    prisma.athlete.findUnique({ where: { userId }, select: { id: true, gender: true, seasons: true } }),
  ])
  if (!meet?.intrasquad) throw new IntrasquadError("Not found", 404)
  const run = meet.intrasquad
  const swimmer = athlete
    ? await prisma.intrasquadSwimmer.findUnique({
        where: { intrasquadId_athleteId: { intrasquadId: run.id, athleteId: athlete.id } },
        include: { entries: true },
      })
    : null
  const eligible = athlete != null && athlete.seasons.includes(meet.season)
  const open = signupsAreOpen(run)
  return { meet, run, athlete, swimmer, eligible, open }
}

export async function loadSignup(meetId: string, userId: string): Promise<IntrasquadSignup> {
  const { meet, run, athlete, swimmer, eligible, open } = await loadContext(meetId, userId)
  const events = run.events.filter((e) => e.gender === "X" || e.gender === athlete?.gender).sort(compareIntrasquadEvents)
  const bests = athlete ? (await loadBests({ id: athlete.id }, events.map((e) => e.event), meet.course))[athlete.id] : undefined
  return {
    open,
    closesAt: run.signupClosesAt?.toISOString() ?? null,
    timeZone: meet.timeZone,
    maxEvents: run.maxEvents,
    maxRelays: run.maxRelays,
    eligible,
    events: events.map(({ id, event, gender, isRelay, postedAt }) => ({
      id,
      // The order is made from the sign-ups, so there are no numbers yet.
      number: 0,
      event,
      gender,
      isRelay,
      posted: postedAt != null,
    })),
    entries: (swimmer?.entries ?? []).map((e) => ({
      eventId: e.eventId,
      seedMs: e.coachSeedMs ?? e.seedMs,
      locked: e.coachSeedMs != null,
    })),
    bests: Object.fromEntries(events.flatMap((e) => (!e.isRelay && bests?.[e.event] ? [[e.id, bests[e.event]]] : []))),
  }
}

/** Save an athlete's own sign-up in place of their last; no entries withdraws them. */
export async function saveSignup(meetId: string, userId: string, raw: unknown): Promise<IntrasquadSignup> {
  const { run, athlete, swimmer, eligible, open } = await loadContext(meetId, userId)
  if (!athlete || !eligible) throw new IntrasquadError("You're not on this season's roster", 403)
  if (!open) throw new IntrasquadError("Sign-ups are closed", 403)

  const body = (raw && typeof raw === "object" ? raw : {}) as { entries?: unknown }
  if (!Array.isArray(body.entries)) throw new IntrasquadError("Choose your events")
  const entries = new Map<string, number | null>()
  for (const item of body.entries as { eventId?: unknown; seedMs?: unknown }[]) {
    const event = run.events.find((e) => e.id === item?.eventId)
    if (!event || (event.gender !== "X" && event.gender !== athlete.gender)) throw new IntrasquadError("Choose your events again")
    const ms = item.seedMs
    const valid = typeof ms === "number" && Number.isInteger(ms) && ms > 0 && ms < 3_600_000
    if (!event.isRelay && !valid) throw new IntrasquadError(`Enter a time for ${event.event}`)
    entries.set(event.id, event.isRelay ? null : (ms as number))
  }
  const relays = [...entries.values()].filter((ms) => ms == null).length
  if (run.maxEvents != null && entries.size - relays > run.maxEvents) {
    throw new IntrasquadError(`Choose up to ${run.maxEvents} individual events`)
  }
  if (run.maxRelays != null && relays > run.maxRelays) throw new IntrasquadError(`Choose up to ${run.maxRelays} relays`)

  await prisma.$transaction(async (tx) => {
    // Sign-ups may have closed, or the heat sheet gone final, since the check above.
    const still = await tx.intrasquad.count({ where: { id: run.id, signupsOpen: true, heatSheetFinalAt: null } })
    if (!still) throw new IntrasquadError("Sign-ups are closed", 403)
    // Relays already built with them, and lanes placed by hand, no longer match what they entered.
    const dropped = (swimmer?.entries ?? []).filter((e) => !entries.has(e.eventId)).map((e) => e.eventId)
    const theirs = await tx.intrasquadRelay.findMany({
      where: { eventId: entries.size === 0 ? undefined : { in: dropped }, event: { intrasquadId: run.id }, legs: { has: athlete.id } },
      select: { eventId: true, team: true, legs: true },
    })
    if (theirs.length > 0) await tx.intrasquadRelay.deleteMany({ where: { OR: relaySetsWith(theirs, new Set([athlete.id])) } })
    await tx.intrasquadLane.deleteMany({ where: { event: { intrasquadId: run.id }, eventId: { in: [...entries.keys(), ...dropped] } } })
    await tx.intrasquad.update({ where: { id: run.id }, data: { version: { increment: 1 } } })
    if (entries.size === 0) {
      await tx.intrasquadSwimmer.deleteMany({ where: { intrasquadId: run.id, athleteId: athlete.id } })
      return
    }
    const saved = await tx.intrasquadSwimmer.upsert({
      where: { intrasquadId_athleteId: { intrasquadId: run.id, athleteId: athlete.id } },
      create: { intrasquadId: run.id, athleteId: athlete.id },
      update: {},
    })
    await tx.intrasquadEntry.deleteMany({ where: { swimmerId: saved.id, eventId: { in: dropped } } })
    for (const [eventId, seedMs] of entries) {
      const current = swimmer?.entries.find((e) => e.eventId === eventId)
      // A coach's time stays, whatever is sent.
      if (current?.coachSeedMs != null) continue
      await tx.intrasquadEntry.upsert({
        where: { swimmerId_eventId: { swimmerId: saved.id, eventId } },
        create: { swimmerId: saved.id, eventId, seedMs },
        update: { seedMs },
      })
    }
  }, { timeout: 20_000 })
  return loadSignup(meetId, userId)
}
