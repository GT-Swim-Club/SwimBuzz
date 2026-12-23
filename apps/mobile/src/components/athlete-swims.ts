import { INDIVIDUAL_SWIM_EVENTS } from "@swimbuzz/shared"

/** A swim as the athlete API returns it. */
export type SwimRow = {
  id?: string
  event?: string
  course?: string
  timeMs?: number
  date?: string
  meet?: string
  meetRef?: { id?: string; name?: string; slug?: string; season?: string; unofficial?: boolean } | null
  /** Set on a relay split (leg 2–4 of a relay): shown in history and as an extra PB row only. */
  relayEvent?: string
}

export const COURSES = ["SCY", "LCM", "SCM"] as const
export type SwimCourse = (typeof COURSES)[number]

/** Best time per event · course. */
export function bestByEventCourse(swims: SwimRow[]): Map<string, SwimRow> {
  const best = new Map<string, SwimRow>()
  for (const swim of swims) {
    if (!swim.event || !swim.course || typeof swim.timeMs !== "number") continue
    const key = `${swim.event}·${swim.course}`
    const prev = best.get(key)
    if (!prev || (prev.timeMs ?? Infinity) > swim.timeMs) best.set(key, swim)
  }
  return best
}

const eventRank = new Map(INDIVIDUAL_SWIM_EVENTS.map((event, index) => [event, index]))

/** Free, Back, Breast, Fly, IM, each shortest first; anything else last, by name. */
export function compareSwimEvents(a = "", b = ""): number {
  return (eventRank.get(a) ?? 999) - (eventRank.get(b) ?? 999) || a.localeCompare(b)
}

/** An event's flat-start PB, and the relay split that beats it (or stands alone with no flat swim). */
export type PersonalBest = { event: string; flat: SwimRow | null; split: SwimRow | null }

/** One course's PBs, one per event, in event order. */
export function personalBests(swims: SwimRow[], relaySplits: SwimRow[], course: string): PersonalBest[] {
  const inCourse = (swim: SwimRow) => swim.course === course
  const rows = new Map<string, PersonalBest>()
  for (const [key, flat] of bestByEventCourse(swims.filter(inCourse))) {
    rows.set(key, { event: flat.event!, flat, split: null })
  }
  for (const [key, split] of bestByEventCourse(relaySplits.filter(inCourse))) {
    const row = rows.get(key)
    if (!row) rows.set(key, { event: split.event!, flat: null, split })
    else if ((split.timeMs as number) < (row.flat?.timeMs ?? Infinity)) row.split = split
  }
  return [...rows.values()].sort((a, b) => compareSwimEvents(a.event, b.event))
}

export type MeetSwims = { key: string; name: string; meetId: string | null; date: string | null; unofficial: boolean; swims: SwimRow[] }

/** Every swim, newest meet first. Swims with no linked meet group by meet name within a season's span. */
export function swimsByMeet(swims: SwimRow[]): MeetSwims[] {
  const sorted = [...swims].sort((a, b) => Date.parse(b.date ?? "") - Date.parse(a.date ?? "") || 0)
  const groups: MeetSwims[] = []
  const open = new Map<string, MeetSwims>()
  for (const swim of sorted) {
    const name = swim.meetRef?.name || swim.meet || "Meet"
    const id = swim.meetRef?.id ?? null
    // A yearly meet repeats its name, so an unlinked one is keyed by its year too.
    const key = id ?? `${name}|${(swim.date ?? "").slice(0, 4)}`
    let group = open.get(key)
    if (!group) {
      group = {
        key,
        name,
        meetId: id,
        date: swim.date ?? null,
        unofficial: swim.meetRef?.unofficial === true,
        swims: [],
      }
      open.set(key, group)
      groups.push(group)
    }
    group.swims.push(swim)
  }
  for (const group of groups) group.swims.sort((a, b) => compareSwimEvents(a.event, b.event))
  return groups
}
