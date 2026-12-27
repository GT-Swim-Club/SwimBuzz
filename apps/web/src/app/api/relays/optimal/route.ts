import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { Course, Gender, Prisma } from "@prisma/client"
import { canonicalizeStrokeEvent } from "@/lib/swim/swim-parse"
import { getSession } from "@/lib/auth/session"
import { athletePreferredName } from "@swimbuzz/shared"
import { currentSeason } from "@/lib/season"
import { isMeetFinalRoster } from "@/lib/meet/meet-roster-import"
import { loadRelaySplits } from "@/lib/meet/relay-splits"

// medley leg → individual event name in DB
const MEDLEY_LEG_EVENTS: Record<string, string[]> = {
  back: ["100 Back", "50 Back", "25 Back"],
  breast: ["100 Breast", "50 Breast", "25 Breast"],
  fly: ["100 Fly", "50 Fly", "25 Fly"],
  free: ["100 Free", "50 Free", "25 Free"],
}

const RELAY_LETTERS = ["A", "B", "C", "D"] as const

/** Times given at an intrasquad's sign-ups, by athlete id then stroke. Anything malformed is left out. */
function parseSignupTimes(raw: unknown): Map<string, Record<string, number>> {
  const out = new Map<string, Record<string, number>>()
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out
  for (const [id, strokes] of Object.entries(raw)) {
    if (!strokes || typeof strokes !== "object") continue
    const times = Object.entries(strokes).filter(
      (entry): entry is [string, number] => typeof entry[1] === "number" && Number.isInteger(entry[1]) && entry[1] > 0
    )
    if (times.length > 0) out.set(id, Object.fromEntries(times))
  }
  return out
}
const MEDLEY_LEGS = ["back", "breast", "fly", "free"] as const

function permutations<T>(arr: T[]): T[][] {
  if (arr.length <= 1) return [arr]
  return arr.flatMap((v, i) =>
    permutations([...arr.slice(0, i), ...arr.slice(i + 1)]).map((p) => [v, ...p])
  )
}

function combinations(arr: string[], k: number): string[][] {
  if (k === 0) return [[]]
  if (arr.length < k) return []
  const [first, ...rest] = arr
  return [
    ...combinations(rest, k - 1).map((c) => [first, ...c]),
    ...combinations(rest, k),
  ]
}

const SLOT_ORDERS = permutations([0, 1, 2, 3])

/**
 * The best relay from `candidates` when some legs may go NT: fewest NT legs, then the fastest
 * timed legs. `slotMs(id, slot)` is a swimmer's time on that leg, undefined when they have none;
 * `allowed(order)` vets a lineup, legs 1–4 in order.
 */
function bestPartialTeam(
  candidates: string[],
  slotMs: (id: string, slot: number) => number | undefined,
  allowed: (order: string[]) => boolean
): { order: string[]; totalMs: number | null } | null {
  let best: { order: string[]; nt: number; timedMs: number } | null = null
  for (const combo of combinations(candidates, 4)) {
    for (const perm of SLOT_ORDERS) {
      if (!allowed(perm.map((i) => combo[i]))) continue
      let nt = 0
      let timedMs = 0
      for (let slot = 0; slot < 4; slot++) {
        const ms = slotMs(combo[perm[slot]], slot)
        if (ms == null) nt++
        else timedMs += ms
      }
      if (!best || nt < best.nt || (nt === best.nt && timedMs < best.timedMs)) {
        best = { order: perm.map((i) => combo[i]), nt, timedMs }
      }
    }
  }
  return best && { order: best.order, totalMs: best.nt === 0 ? best.timedMs : null }
}

function parseRelayCount(raw: unknown): number {
  const n = Number(raw)
  if (!Number.isFinite(n)) return 1
  return Math.min(4, Math.max(1, Math.round(n)))
}

function fullName(
  athlete: { firstName: string; lastName: string; preferredName?: string | null } | undefined
): string {
  if (!athlete) return "Unknown"
  return athletePreferredName(athlete)
}

/** A time on record for one swimmer and stroke; relay splits only count after the lead-off. */
type TimePick = {
  timeMs: number
  relaySplit: boolean
  sourceDate: Date | null
  /** A relay split swum at an unofficial meet (flat-start picks learn theirs in attachSourceDates). */
  unofficial?: boolean
  /** Given at sign-up rather than swum. */
  signup?: boolean
}

/** `leadoff`: flat-start best (leg 1). `rolling`: a relay split, set only when it beats leadoff for legs 2–4. */
type AthleteTimes = { leadoff?: TimePick; rolling?: TimePick }

type BuiltLeg = {
  athleteId: string
  name: string
  event: string
  /** null = no time on record (NT). */
  timeMs: number | null
  sourceDate?: Date | null
  /** The source swim falls outside the preferred date range (fallback time). */
  outsideWindow?: boolean
  gender?: Gender
  leg?: string
  /** Timed from a relay split (legs 2–4 only) rather than a flat-start swim. */
  relaySplit?: boolean
  /** The time is from an unofficial meet (intrasquad): shown "*22.31". */
  unofficial?: boolean
  /** What the swimmer said they'd go when they signed up. */
  signup?: boolean
}

type StrokeTime = {
  timeMs: number
  event: string
  sourceDate: Date | null
  outsideWindow: boolean
  relaySplit?: boolean
  unofficial?: boolean
  signup?: boolean
}

type StrokeTimes = Record<
  string,
  {
    name: string
    gender?: Gender
    /** Flat-start times — usable on any leg. */
    times: Record<string, StrokeTime>
    /** Faster relay-split times — usable on legs 2–4 only. */
    splitTimes?: Record<string, StrokeTime>
  }
>

type BuiltTeam = {
  letter: string
  /** null while any leg is NT. */
  totalMs: number | null
  legs: BuiltLeg[]
}

/** Timed legs fastest first, NT legs last. */
const byLegTime = (a: BuiltLeg, b: BuiltLeg) => (a.timeMs ?? Infinity) - (b.timeMs ?? Infinity)

export async function POST(req: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await req.json()
  const {
    relayEvent,
    course = "SCY",
    gender = "M",
    withinDays = null,
    limitDays = null,
    athleteIds = null,
    meetId = null,
  } = body
  // In place of those swimmers' times on record. They only swim the strokes they gave one for.
  const signupTimes = parseSignupTimes(body.signupTimes)
  const sitsOut = (id: string, stroke: string) => signupTimes.has(id) && !signupTimes.get(id)![stroke]
  const relayCount = parseRelayCount(body.relayCount ?? body.count ?? 1)

  if (!relayEvent || typeof relayEvent !== "string") {
    return NextResponse.json({ error: "relayEvent is required" }, { status: 400 })
  }

  // 4x50 / 4x100 / 4x200 → 200 / 400 / 800 (and Freestyle → Free).
  const normalizedRelay = canonicalizeStrokeEvent(relayEvent)
    .replace(/\bMixed\s+/gi, "")
    .replace(/\s+/g, " ")
    .trim()
  const totalDist = parseInt(normalizedRelay, 10)
  if (!Number.isFinite(totalDist) || totalDist <= 0 || totalDist % 4 !== 0) {
    return NextResponse.json(
      { error: "Unrecognized relay event (expected e.g. 200 Free Relay or 4x50 Free Relay)" },
      { status: 400 }
    )
  }
  const legDist = totalDist / 4

  const isMedley = /\bmedley\b/i.test(normalizedRelay)
  const courseEnum = course as Course

  const days = Number(withinDays)
  const sinceDate =
    Number.isFinite(days) && days > 0
      ? new Date(Date.now() - days * 24 * 60 * 60 * 1000)
      : null

  // Hard window: swims before this date are ignored entirely, even when faster.
  const limit = Number(limitDays)
  const limitDate =
    Number.isFinite(limit) && limit > 0
      ? new Date(Date.now() - limit * 24 * 60 * 60 * 1000)
      : null

  // Window to prefer: swims inside it win, else the best from any date (within the limit).
  const windowStart = sinceDate ? (limitDate && limitDate > sinceDate ? limitDate : sinceDate) : null

  const faster = (a: TimePick | undefined, b: TimePick | undefined) =>
    !a ? b : !b ? a : b.timeMs < a.timeMs ? b : a

  // Lead-off and relay-split times per athlete for one stroke's events.
  const strokeBests = async (stroke: string, events: string[], ids: string[]): Promise<Map<string, AthleteTimes>> => {
    const where: Prisma.SwimWhereInput = {
      event: { in: events },
      course: courseEnum,
      athleteId: { in: ids },
      ...(limitDate ? { date: { gte: limitDate } } : {}),
    }
    const [anyDate, inWindow] = await Promise.all([
      prisma.swim.groupBy({ by: ["athleteId"], where, _min: { timeMs: true } }),
      windowStart
        ? prisma.swim.groupBy({
            by: ["athleteId"],
            where: { ...where, date: { gte: windowStart } },
            _min: { timeMs: true },
          })
        : Promise.resolve([]),
    ])
    const flat = (rows: typeof anyDate) =>
      new Map(
        rows
          .filter((row) => row._min.timeMs != null)
          .map((row) => [row.athleteId, { timeMs: row._min.timeMs!, relaySplit: false, sourceDate: null }])
      )
    const flatAny = flat(anyDate)
    const flatWindow = flat(inWindow)

    const idSet = new Set(ids)
    const splitAny = new Map<string, TimePick>()
    const splitWindow = new Map<string, TimePick>()
    for (const split of relaySplits) {
      if (!idSet.has(split.athleteId) || !events.includes(split.event)) continue
      const pick = {
        timeMs: split.timeMs,
        relaySplit: true,
        sourceDate: split.date,
        unofficial: split.meet?.unofficial ?? false,
      }
      splitAny.set(split.athleteId, faster(splitAny.get(split.athleteId), pick)!)
      if (windowStart && split.date >= windowStart) {
        splitWindow.set(split.athleteId, faster(splitWindow.get(split.athleteId), pick)!)
      }
    }

    const out = new Map<string, AthleteTimes>()
    for (const id of new Set([...flatAny.keys(), ...splitAny.keys()])) {
      const leadoff = flatWindow.get(id) ?? flatAny.get(id)
      const inWin = faster(flatWindow.get(id), splitWindow.get(id))
      const best = inWin ?? faster(flatAny.get(id), splitAny.get(id))
      out.set(id, { leadoff, rolling: best?.relaySplit ? best : undefined })
    }
    for (const id of ids) {
      const timeMs = signupTimes.get(id)?.[stroke]
      if (timeMs) out.set(id, { leadoff: { timeMs, relaySplit: false, sourceDate: null, signup: true } })
      else if (sitsOut(id, stroke)) out.delete(id)
    }
    return out
  }

  /** Time for legs 2–4: a faster relay split, else the flat-start time. */
  const rollingPick = (t: AthleteTimes | undefined) => t?.rolling ?? t?.leadoff

  const sourceKey = (row: Pick<BuiltLeg, "athleteId" | "event" | "timeMs">) =>
    `${row.athleteId}|${row.event}|${row.timeMs}`
  const attachSourceDates = async (legs: BuiltLeg[]): Promise<BuiltLeg[]> => {
    if (legs.length === 0) return legs
    // Relay splits already carry their date; look up the swim behind every flat-start time.
    const swimLegs = legs.filter(
      (leg): leg is BuiltLeg & { timeMs: number } => !leg.relaySplit && !leg.signup && leg.timeMs != null
    )
    const sourceSwims = swimLegs.length
      ? await prisma.swim.findMany({
          where: {
            course: courseEnum,
            ...(limitDate ? { date: { gte: limitDate } } : {}),
            OR: swimLegs.map((leg) => ({
              athleteId: leg.athleteId,
              event: leg.event,
              timeMs: leg.timeMs,
            })),
          },
          select: {
            athleteId: true,
            event: true,
            timeMs: true,
            date: true,
            meetRef: { select: { unofficial: true } },
          },
          orderBy: { date: "desc" },
        })
      : []
    const sources = new Map<string, { date: Date; unofficial: boolean }>()
    for (const swim of sourceSwims) {
      const key = sourceKey(swim)
      if (!sources.has(key)) sources.set(key, { date: swim.date, unofficial: swim.meetRef?.unofficial ?? false })
    }
    return legs.map((leg) => {
      if (leg.timeMs == null || leg.signup) return { ...leg, sourceDate: null, outsideWindow: false }
      const source = leg.relaySplit ? null : sources.get(sourceKey(leg))
      const sourceDate = leg.relaySplit ? (leg.sourceDate ?? null) : (source?.date ?? null)
      const unofficial = leg.relaySplit ? leg.unofficial === true : source?.unofficial === true
      return {
        ...leg,
        sourceDate,
        outsideWindow: sinceDate != null && (sourceDate == null || sourceDate < sinceDate),
        ...(unofficial ? { unofficial: true } : {}),
      }
    })
  }

  const signupPool =
    Array.isArray(athleteIds) && athleteIds.every((id: unknown) => typeof id === "string")
      ? (athleteIds as string[]).filter(Boolean)
      : null
  if (signupPool && signupPool.length === 0) {
    return NextResponse.json(
      { error: "No athletes available for this relay filter" },
      { status: 400 }
    )
  }

  // Only the season roster is eligible: the meet's season, else the current one —
  // narrowed to the meet's final roster once one is imported.
  let season = currentSeason()
  let finalRoster: string[] | null = null
  if (typeof meetId === "string" && meetId) {
    const meet = await prisma.meet.findFirst({
      where: { OR: [{ id: meetId }, { slug: meetId }] },
      select: { season: true, finalRoster: true },
    })
    if (!meet) return NextResponse.json({ error: "Meet not found" }, { status: 404 })
    season = meet.season
    if (isMeetFinalRoster(meet.finalRoster)) finalRoster = meet.finalRoster.athleteIds
  }

  const eligibleAthletes = await prisma.athlete.findMany({
    where: {
      seasons: { has: season },
      ...(gender === "X" ? {} : { gender: gender as Gender }),
      AND: [
        ...(signupPool ? [{ id: { in: signupPool } }] : []),
        ...(finalRoster ? [{ id: { in: finalRoster } }] : []),
      ],
    },
    select: { id: true, firstName: true, lastName: true, preferredName: true, gender: true },
  })
  const eligibleIds = eligibleAthletes.map((a) => a.id)
  const athleteMap = Object.fromEntries(eligibleAthletes.map((a) => [a.id, a]))
  if (eligibleIds.length === 0) {
    return NextResponse.json(
      { error: "No matching athletes found for this relay" },
      { status: 400 }
    )
  }

  const relaySplits = await loadRelaySplits({ athleteIds: eligibleIds, course: courseEnum, since: limitDate })

  // Every pool athlete's time per leg stroke, so the builder can swap anyone in.
  const buildStrokeTimes = async (rows: BuiltLeg[]): Promise<StrokeTimes> => {
    const strokeTimes: StrokeTimes = {}
    for (const row of await attachSourceDates(rows)) {
      if (!row.leg || row.timeMs == null) continue
      const entry = (strokeTimes[row.athleteId] ??= { name: row.name, gender: row.gender, times: {} })
      const time: StrokeTime = {
        timeMs: row.timeMs,
        event: row.event,
        sourceDate: row.sourceDate ?? null,
        outsideWindow: row.outsideWindow ?? false,
        ...(row.relaySplit ? { relaySplit: true } : {}),
        ...(row.unofficial ? { unofficial: true } : {}),
        ...(row.signup ? { signup: true } : {}),
      }
      if (row.relaySplit) (entry.splitTimes ??= {})[row.leg] = time
      else entry.times[row.leg] = time
    }
    return strokeTimes
  }

  /** A relay leg; no `pick` = NT. */
  const legOf = (athleteId: string, event: string, pick: TimePick | undefined, leg?: string): BuiltLeg => ({
    athleteId,
    name: fullName(athleteMap[athleteId]),
    gender: athleteMap[athleteId]?.gender,
    event,
    timeMs: pick?.timeMs ?? null,
    ...(pick?.relaySplit
      ? { relaySplit: true, sourceDate: pick.sourceDate, ...(pick.unofficial ? { unofficial: true } : {}) }
      : {}),
    ...(pick?.signup ? { signup: true } : {}),
    ...(leg ? { leg } : {}),
  })

  const mixedRelay = gender === "X"
  /** Mixed free relays swim men on legs 1–2 and women on legs 3–4. */
  const isMMFF = (order: string[]) =>
    order.length === 4 && order.every((id, leg) => athleteMap[id]?.gender === (leg < 2 ? Gender.M : Gender.F))
  const hasMixedSplit = (combo: string[]) =>
    combo.filter((id) => athleteMap[id]?.gender === Gender.M).length === 2 &&
    combo.filter((id) => athleteMap[id]?.gender === Gender.F).length === 2

  /**
   * Swimmers worth trying for a relay that needs NT legs: the fastest few by each leg time, plus
   * enough swimmers with no times at all to fill a relay — per gender for mixed relays.
   */
  const fillCandidates = (used: Set<string>, legTimes: ((id: string) => number | undefined)[]) => {
    const left = eligibleIds.filter((id) => !used.has(id))
    const pools = mixedRelay
      ? [Gender.M, Gender.F].map((g) => left.filter((id) => athleteMap[id]?.gender === g))
      : [left]
    const out = new Set<string>()
    for (const pool of pools) {
      for (const ms of legTimes) {
        for (const id of pool
          .filter((id) => ms(id) != null)
          .sort((a, b) => ms(a)! - ms(b)!)
          .slice(0, mixedRelay ? 4 : 8)) {
          out.add(id)
        }
      }
      for (const id of pool
        .filter((id) => legTimes.every((ms) => ms(id) == null))
        .sort((a, b) => fullName(athleteMap[a]).localeCompare(fullName(athleteMap[b])))
        .slice(0, mixedRelay ? 2 : 4)) {
        out.add(id)
      }
    }
    return [...out]
  }

  /** Relay swimmers with no time on record still get an entry, so they can be benched and swapped back. */
  const withUntimedSwimmers = (strokeTimes: StrokeTimes, teams: BuiltTeam[]): StrokeTimes => {
    for (const leg of teams.flatMap((team) => team.legs)) {
      strokeTimes[leg.athleteId] ??= { name: leg.name, gender: leg.gender, times: {} }
    }
    return strokeTimes
  }

  /** strokeTimes rows: each swimmer's lead-off time and, when faster, their relay split. */
  const strokeTimeRows = (times: Map<string, AthleteTimes>, event: string, stroke: string): BuiltLeg[] =>
    [...times].flatMap(([id, t]) =>
      [t.leadoff, t.rolling]
        .filter((pick): pick is TimePick => Boolean(pick))
        .map((pick) => legOf(id, event, pick, stroke))
    )

  if (!isMedley) {
    const eventName = `${legDist} Free`
    const mixed = mixedRelay

    if (mixed) {
      const hasMen = eligibleAthletes.some((a) => a.gender === Gender.M)
      const hasWomen = eligibleAthletes.some((a) => a.gender === Gender.F)
      if (!hasMen || !hasWomen) {
        return NextResponse.json(
          { error: "Mixed relays need at least one man and one woman in the pool" },
          { status: 400 }
        )
      }
    }

    const times = await strokeBests("free", [eventName], eligibleIds)
    const strokeTimes = await buildStrokeTimes(strokeTimeRows(times, eventName, "free"))
    /** Legs 2–4 fastest first — in a mixed relay, the other man, then the women (MMFF). */
    const orderRest = (legs: BuiltLeg[]) =>
      mixed
        ? [Gender.M, Gender.F].flatMap((g) => legs.filter((leg) => athleteMap[leg.athleteId]?.gender === g).sort(byLegTime))
        : [...legs].sort(byLegTime)
    const rollMs = (id: string) => rollingPick(times.get(id))!.timeMs
    const leadMs = (id: string) => times.get(id)?.leadoff?.timeMs

    // Best four in the pool: three swim their legs 2–4 time (a relay split when faster) and one
    // leads off from a flat start — whoever loses the least by leading off (a man, in a mixed relay).
    const bestFreeFromPool = (available: Set<string>) => {
      const pools = mixed
        ? [Gender.M, Gender.F].map((g) => [...available].filter((id) => athleteMap[id]?.gender === g))
        : [[...available]]
      const perPool = mixed ? 4 : 8
      const candidates = new Set<string>()
      for (const pool of pools) {
        for (const id of [...pool].sort((a, b) => rollMs(a) - rollMs(b)).slice(0, perPool)) {
          candidates.add(id)
        }
        for (const id of pool
          .filter((id) => leadMs(id) != null)
          .sort((a, b) => leadMs(a)! - leadMs(b)!)
          .slice(0, perPool)) {
          candidates.add(id)
        }
      }

      let best: { total: number; leadoff: string; rest: string[] } | null = null
      for (const combo of combinations([...candidates], 4)) {
        if (mixed && combo.filter((id) => athleteMap[id]?.gender === Gender.M).length !== 2) continue
        let leadoff: string | null = null
        let leadoffCost = Infinity
        for (const id of combo) {
          if (mixed && athleteMap[id]?.gender !== Gender.M) continue
          const lead = leadMs(id)
          if (lead == null) continue
          if (lead - rollMs(id) < leadoffCost) {
            leadoffCost = lead - rollMs(id)
            leadoff = id
          }
        }
        if (!leadoff) continue
        const total = combo.reduce((sum, id) => sum + rollMs(id), 0) + leadoffCost
        if (!best || total < best.total) {
          best = { total, leadoff, rest: combo.filter((id) => id !== leadoff) }
        }
      }
      return best
    }

    const available = new Set(times.keys())
    const teams: BuiltTeam[] = []
    for (let t = 0; t < relayCount; t++) {
      const found = bestFreeFromPool(available)
      if (!found) break
      available.delete(found.leadoff)
      for (const id of found.rest) available.delete(id)
      const legs = await attachSourceDates([
        legOf(found.leadoff, eventName, times.get(found.leadoff)!.leadoff!),
        ...orderRest(found.rest.map((id) => legOf(id, eventName, rollingPick(times.get(id))))),
      ])
      teams.push({ letter: RELAY_LETTERS[t] ?? String(t + 1), totalMs: found.total, legs })
    }

    // Out of fully timed relays: fill the rest with whoever's left, NT legs included.
    const used = new Set(teams.flatMap((team) => team.legs.map((leg) => leg.athleteId)))
    const rollingMs = (id: string) => rollingPick(times.get(id))?.timeMs
    while (teams.length < relayCount) {
      const found = bestPartialTeam(
        fillCandidates(used, [leadMs, rollingMs]),
        (id, slot) => (slot === 0 ? leadMs(id) : rollingMs(id)),
        mixed ? isMMFF : () => true
      )
      if (!found) break
      for (const id of found.order) used.add(id)
      const [leadoff, ...rest] = found.order
      const legs = await attachSourceDates([
        legOf(leadoff, eventName, times.get(leadoff)?.leadoff),
        ...orderRest(rest.map((id) => legOf(id, eventName, rollingPick(times.get(id))))),
      ])
      teams.push({ letter: RELAY_LETTERS[teams.length] ?? String(teams.length + 1), totalMs: found.totalMs, legs })
    }

    if (teams.length === 0) {
      return NextResponse.json(
        {
          error: mixed
            ? "Not enough athletes to build a mixed relay (needs two men and two women)"
            : "Not enough athletes to build a relay",
        },
        { status: 400 }
      )
    }

    const remaining = [...available].filter((id) => !used.has(id)).sort((a, b) => rollMs(a) - rollMs(b))
    const alternateIds = mixed
      ? [Gender.M, Gender.F].flatMap((g) => remaining.filter((id) => athleteMap[id]?.gender === g).slice(0, 4))
      : remaining.slice(0, 8)
    const alternates: BuiltLeg[] = await attachSourceDates(
      alternateIds.map((id) => legOf(id, eventName, rollingPick(times.get(id))))
    )

    return NextResponse.json({
      relay: normalizedRelay,
      course,
      teams,
      totalMs: teams[0].totalMs,
      legs: teams[0].legs,
      alternates,
      strokeTimes: withUntimedSwimmers(strokeTimes, teams),
    })
  }

  // --- MEDLEY RELAY ---
  const strokeEvent = (stroke: string) => `${legDist} ${stroke.charAt(0).toUpperCase()}${stroke.slice(1)}`
  const timeLookup: Record<string, Record<string, number>> = {}
  const pickLookup: Record<string, Record<string, TimePick>> = {}
  const strokeTimeLegs: BuiltLeg[] = []
  for (const leg of MEDLEY_LEGS) {
    const eventNames = MEDLEY_LEG_EVENTS[leg].filter((e) => e.startsWith(`${legDist}`))
    const times = await strokeBests(leg, eventNames, eligibleIds)
    for (const [id, t] of times) {
      // Backstroke leads off from the water (flat start only); breast, fly and free follow an exchange.
      const pick = leg === "back" ? t.leadoff : rollingPick(t)
      if (!pick) continue
      ;(timeLookup[id] ??= {})[leg] = pick.timeMs
      ;(pickLookup[id] ??= {})[leg] = pick
    }
    strokeTimeLegs.push(...strokeTimeRows(times, strokeEvent(leg), leg))
  }

  function bestMedleyFromPool(available: Set<string>, isMixed: boolean) {
    const optimizerIds = new Set<string>()
    for (const stroke of MEDLEY_LEGS) {
      const ranked = [...available]
        .filter((id) => timeLookup[id]?.[stroke])
        .sort((a, b) => timeLookup[a][stroke] - timeLookup[b][stroke])
      if (isMixed) {
        for (const athleteGender of ["M", "F"]) {
          for (const id of ranked
            .filter((id) => athleteMap[id]?.gender === athleteGender)
            .slice(0, 4)) {
            optimizerIds.add(id)
          }
        }
      } else {
        for (const id of ranked.slice(0, 8)) optimizerIds.add(id)
      }
    }
    const candidates = [...optimizerIds].filter((id) => timeLookup[id])
    const combos = combinations(candidates, 4)

    let bestTotal = Infinity
    let bestAssignment: { leg: string; athleteId: string; timeMs: number }[] = []

    for (const extra of combos) {
      const combo = extra
      if (isMixed) {
        let men = 0
        let women = 0
        for (const id of combo) {
          if (athleteMap[id]?.gender === "M") men++
          else if (athleteMap[id]?.gender === "F") women++
        }
        if (men !== 2 || women !== 2) continue
      }
      for (const perm of permutations([...MEDLEY_LEGS])) {
        let total = 0
        let valid = true
        for (let i = 0; i < 4; i++) {
          const t = timeLookup[combo[i]]?.[perm[i]]
          if (!t) {
            valid = false
            break
          }
          total += t
        }
        if (valid && total < bestTotal) {
          bestTotal = total
          bestAssignment = perm.map((leg, i) => ({
            leg,
            athleteId: combo[i],
            timeMs: timeLookup[combo[i]][leg],
          }))
        }
      }
    }

    if (!bestAssignment.length || !Number.isFinite(bestTotal)) return null
    return { bestTotal, bestAssignment }
  }

  const available = new Set(Object.keys(timeLookup))
  const teams: BuiltTeam[] = []
  const LEG_ORDER = ["back", "breast", "fly", "free"]

  for (let t = 0; t < relayCount; t++) {
    const found = bestMedleyFromPool(available, gender === "X")
    if (!found) break
    for (const a of found.bestAssignment) available.delete(a.athleteId)

    const resultLegs: BuiltLeg[] = await attachSourceDates(
      found.bestAssignment
        .sort((a, b) => LEG_ORDER.indexOf(a.leg) - LEG_ORDER.indexOf(b.leg))
        .map((a) => legOf(a.athleteId, strokeEvent(a.leg), pickLookup[a.athleteId][a.leg], a.leg))
    )

    teams.push({
      letter: RELAY_LETTERS[t] ?? String(t + 1),
      totalMs: found.bestTotal,
      legs: resultLegs,
    })
  }

  // Out of fully timed relays: fill the rest with whoever's left, NT legs included.
  const usedIds = new Set(teams.flatMap((team) => team.legs.map((leg) => leg.athleteId)))
  while (teams.length < relayCount) {
    const found = bestPartialTeam(
      fillCandidates(
        usedIds,
        MEDLEY_LEGS.map((stroke) => (id: string) => timeLookup[id]?.[stroke])
      ),
      (id, slot) => timeLookup[id]?.[MEDLEY_LEGS[slot]],
      (order) => order.every((id, slot) => !sitsOut(id, MEDLEY_LEGS[slot])) && (gender !== "X" || hasMixedSplit(order))
    )
    if (!found) break
    for (const id of found.order) usedIds.add(id)
    const legs = await attachSourceDates(
      found.order.map((id, slot) => {
        const stroke = MEDLEY_LEGS[slot]
        return legOf(id, strokeEvent(stroke), pickLookup[id]?.[stroke], stroke)
      })
    )
    teams.push({ letter: RELAY_LETTERS[teams.length] ?? String(teams.length + 1), totalMs: found.totalMs, legs })
  }

  if (teams.length === 0) {
    return NextResponse.json(
      {
        error:
          gender === "X"
            ? "Not enough athletes to build a mixed medley relay (needs two men and two women)"
            : "Not enough athletes to build a medley relay",
      },
      { status: 400 }
    )
  }

  const remainingAlts: BuiltLeg[] = []
  for (const stroke of MEDLEY_LEGS) {
    const rows = Object.entries(pickLookup)
      .filter(([id, picks]) => !usedIds.has(id) && picks[stroke] != null)
      .map(([id, picks]) => legOf(id, strokeEvent(stroke), picks[stroke], stroke))
      .sort(byLegTime)
    if (gender === "X") {
      for (const alternateGender of [Gender.M, Gender.F]) {
        const alternate = rows.find((row) => row.gender === alternateGender)
        if (alternate) remainingAlts.push(alternate)
      }
    } else {
      remainingAlts.push(...rows.slice(0, 2))
    }
  }
  const alternates: BuiltLeg[] = await attachSourceDates(remainingAlts)
  const strokeTimes = await buildStrokeTimes(strokeTimeLegs)

  return NextResponse.json({
    relay: normalizedRelay,
    course,
    teams,
    totalMs: teams[0].totalMs,
    legs: teams[0].legs,
    alternates,
    strokeTimes: withUntimedSwimmers(strokeTimes, teams),
  })
}
