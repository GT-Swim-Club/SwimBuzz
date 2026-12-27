import { formatTime } from "../format"
import type { IntrasquadEventItem, IntrasquadSignupSettings, IntrasquadState, IntrasquadSwimmerItem } from "../intrasquad"
import { relayLegTags } from "./entry-times"
import { seedCheck } from "./view"

/** The Entries tab's list, by swimmer or by event. */

export type ListedEntry = {
  swimmer: IntrasquadSwimmerItem
  event: IntrasquadEventItem
  /** The event under a swimmer's name, where there's little room: "50 Free", "Mxd 200 Medley". */
  shortName: string
  seedMs: number | null
  /** The entry time; empty for a relay, which has `legs`. */
  time: string
  /** The leg times given for a relay, each with its own `check`. */
  legs: { tag: string | null; time: string; check: string | null }[]
  /** What to check the time against when it looks off: "PB 53.40", or "No PB". */
  check: string | null
  /** Out of the event, or the whole meet. */
  scratched: boolean
}

/** Only a mixed relay says who it's for: any other is the swimmer's own. A medley is always a relay here. */
function shortEntryName(event: IntrasquadEventItem): string {
  if (!event.isRelay) return event.event
  return `${event.gender === "X" ? "Mxd " : ""}${event.event.replace(/ Medley Relay$/, " Medley")}`
}

/** A swimmer's entries, in the order of events. */
export function swimmerEntries(state: IntrasquadState, swimmer: IntrasquadSwimmerItem): ListedEntry[] {
  return state.events.flatMap((event) => {
    const entry = swimmer.entries.find((e) => e.eventId === event.id)
    if (!entry) return []
    const seedMs = entry.coachSeedMs ?? entry.seedMs
    const scratched = swimmer.scratched || entry.scratched
    const check = (ms: number, swim: string) => {
      const best = state.bests[swimmer.athleteId]?.[swim]
      if (scratched || seedCheck(ms, best) == null) return null
      return best ? `PB ${formatTime(best)}` : "No PB"
    }
    return [
      {
        swimmer,
        event,
        shortName: shortEntryName(event),
        seedMs,
        time: seedMs != null ? formatTime(seedMs) : "",
        legs: event.isRelay
          ? relayLegTags(event, entry.legMs).map(({ tag, swim, ms }) => ({ tag, time: formatTime(ms), check: check(ms, swim) }))
          : [],
        check: seedMs != null ? check(seedMs, event.event) : null,
        scratched,
      },
    ]
  })
}

/** The swimmers as women and men, leaving out a group with nobody in it. `count` is without scratches. */
export function swimmersByGender(swimmers: readonly IntrasquadSwimmerItem[]) {
  return ([["Women", "F"], ["Men", "M"]] as const).flatMap(([label, gender]) => {
    const rows = swimmers.filter((s) => s.gender === gender)
    return rows.length > 0 ? [{ label, rows, count: rows.filter((s) => !s.scratched).length }] : []
  })
}

/** Each event these swimmers entered, fastest first and scratches last. `count` is without scratches. */
export function entriesByEvent(state: IntrasquadState, swimmers: readonly IntrasquadSwimmerItem[]) {
  const all = swimmers.flatMap((s) => swimmerEntries(state, s))
  return state.events.flatMap((event) => {
    const rows = all
      .filter((e) => e.event.id === event.id)
      .sort((a, b) => Number(a.scratched) - Number(b.scratched) || (a.seedMs ?? Infinity) - (b.seedMs ?? Infinity) || 0)
    return rows.length > 0 ? [{ event, rows, count: rows.filter((e) => !e.scratched).length }] : []
  })
}

/** Whether swimmers can sign up: it's switched on, and the closing time hasn't passed. */
export function signupsOpenAt(settings: Pick<IntrasquadSignupSettings, "signupsOpen" | "signupClosesAt">, now: number): boolean {
  return settings.signupsOpen && (!settings.signupClosesAt || Date.parse(settings.signupClosesAt) > now)
}
