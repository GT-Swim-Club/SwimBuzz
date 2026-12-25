import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import {
  DEFAULT_INDIVIDUAL_POINTS,
  DEFAULT_INTRASQUAD_SETTINGS,
  DEFAULT_RELAY_POINTS,
  coerceScoringTable,
  meetHasEnded,
  INTRASQUAD_LANE_CHOICES,
  type IntrasquadSettings,
} from "@swimbuzz/shared"
import { IntrasquadError } from "@swimbuzz/shared/intrasquad"

const whole = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null

/** The settings in a request, checked; keys it leaves out are left out here too. */
export function parseSettings(raw: Record<string, unknown>): Partial<IntrasquadSettings> {
  const out: Partial<IntrasquadSettings> = {}
  if ("lanes" in raw) {
    const lanes = Array.isArray(raw.lanes) ? [...new Set(raw.lanes)].sort((a, b) => a - b) : []
    if (lanes.length < 2 || lanes.some((lane) => !INTRASQUAD_LANE_CHOICES.includes(lane))) {
      throw new IntrasquadError("Choose at least two lanes")
    }
    out.lanes = lanes
  }
  if ("watches" in raw) {
    const watches = whole(raw.watches, 1, 3)
    if (watches == null) throw new IntrasquadError("Watches must be 1 to 3")
    out.watches = watches
  }
  if ("splits" in raw) out.splits = raw.splits === true
  if ("phoneTiming" in raw) out.phoneTiming = raw.phoneTiming === true
  for (const key of ["teamOne", "teamTwo"] as const) {
    if (!(key in raw)) continue
    const name = typeof raw[key] === "string" ? raw[key].trim().replace(/\s+/g, " ").slice(0, 24) : ""
    if (!name) throw new IntrasquadError("Name both teams")
    out[key] = name
  }
  return out
}

export const sameLanes = (a: readonly number[], b: readonly number[]) => a.join() === b.join()

/** Two names the meet page can tell apart. */
export function assertTeamNames(one: string, two: string) {
  if (one.toLowerCase() === two.toLowerCase()) throw new IntrasquadError("Give the teams different names")
}

/**
 * The Intrasquad switch in a meet request: its settings when it's on, null when it's off, undefined
 * when the request leaves it alone. The phone sends only `unofficial`, which is the same switch.
 */
function requested(body: Record<string, unknown>): unknown {
  if (body.intrasquad) return body.intrasquad
  if ("unofficial" in body) return body.unofficial === true || body.unofficial === "true" ? {} : null
  return undefined
}

/** Refuse to turn an intrasquad off once people have signed up. Before anything else is saved. */
export async function assertIntrasquadChange(meetId: string, body: Record<string, unknown>): Promise<void> {
  if (requested(body) !== null) return
  const signups = await prisma.intrasquadSwimmer.count({ where: { intrasquad: { meetId } } })
  if (signups > 0) throw new IntrasquadError("This intrasquad already has sign-ups")
}

/**
 * Save the Intrasquad switch. On is always unofficial, and scores by the usual points unless the
 * meet has its own. A meet that's over, or has results, was run without the app: it's marked as an
 * intrasquad with nothing to run.
 */
export async function applyMeetIntrasquad(meetId: string, body: Record<string, unknown>): Promise<void> {
  const raw = requested(body)
  if (raw === undefined) return
  const existing = await prisma.intrasquad.findUnique({ where: { meetId } })
  if (raw === null) {
    if (existing) await prisma.intrasquad.delete({ where: { meetId } })
    return
  }
  if (typeof raw !== "object") return
  const meet = await prisma.meet.findUnique({
    where: { id: meetId },
    select: { scoringTable: true, startsAt: true, endsAt: true, timeZone: true, _count: { select: { swims: true } } },
  })
  if (!existing && meet && (meetHasEnded(meet) || meet._count.swims > 0)) {
    await prisma.meet.update({ where: { id: meetId }, data: { unofficial: true } })
    return
  }
  const input = parseSettings(raw as Record<string, unknown>)
  const next = { ...DEFAULT_INTRASQUAD_SETTINGS, ...(existing ?? {}), ...input }
  assertTeamNames(next.teamOne, next.teamTwo)
  if (existing?.heatSheetFinalAt && !sameLanes(next.lanes, existing.lanes)) {
    throw new IntrasquadError("The heat sheet is final, so lanes can't change")
  }
  await prisma.$transaction([
    prisma.intrasquad.upsert({
      where: { meetId },
      create: { meetId, ...input },
      // Timers and staff with the meet open pick the change up.
      update: { ...input, version: { increment: 1 } },
    }),
    // Lanes placed by hand don't fit another pool.
    ...(existing && !sameLanes(next.lanes, existing.lanes)
      ? [prisma.intrasquadLane.deleteMany({ where: { event: { intrasquad: { meetId } } } })]
      : []),
    prisma.meet.update({
      where: { id: meetId },
      data: {
        unofficial: true,
        ...(coerceScoringTable(meet?.scoringTable)
          ? {}
          : {
              scoringTable: {
                individual: DEFAULT_INDIVIDUAL_POINTS,
                relay: DEFAULT_RELAY_POINTS,
              } as Prisma.InputJsonValue,
            }),
      },
    }),
  ])
}
