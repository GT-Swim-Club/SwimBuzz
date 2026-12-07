// Our fastest relay of the season per Nationals relay event, as the Nationals page, mobile's
// Nationals tab and the qualifiers PDF show it (computed in apps/web lib/qualifiers/nationals-relays).

export type NationalsRelaySwimmer = {
  name: string
  athleteId: string | null
  /** The linked athlete's slug (or id when it has none), for a profile link. */
  athleteSlug: string | null
}

/** Our fastest relay of the season in one relay event. */
export type NationalsRelayBest = {
  timeMs: number
  time: string
  meetId: string
  meetSlug: string | null
  meetName: string
  /** "Nov 7, 2026" */
  date: string
  /** The relay team's key on its meet page (relayTeamKey), for its anchor. */
  relayKey: string | null
  /** Legs 1–4, in order. */
  swimmers: NationalsRelaySwimmer[]
}

/** A Nationals relay event and our fastest relay in it this season (none yet: null). */
export type NationalsRelay = {
  /** "F|200 free relay" */
  key: string
  /** "X" for a mixed relay. */
  gender: "F" | "M" | "X"
  /** "200 Free Relay" */
  event: string
  /** Its number in the season's Nationals order of events, if known. */
  eventNumber: number | null
  /** The Nationals cut's time, or null for an event without one (mixed relays) or a note cut. */
  cutMs: number | null
  /** "1:50.89", or the standards' note ("QUAL for 4x100 Free Relay"); null without a cut. */
  cut: string | null
  best: NationalsRelayBest | null
}

/**
 * "Women 200 Free Relay" when both genders are shown, else just the event; a mixed relay is always
 * "Mixed 200 Free Relay".
 */
export function nationalsRelayTitle(relay: Pick<NationalsRelay, "gender" | "event">, splitGender: boolean): string {
  if (relay.gender === "X") return `Mixed ${relay.event}`
  return splitGender ? `${relay.gender === "F" ? "Women" : "Men"} ${relay.event}` : relay.event
}

function formatGap(ms: number): string {
  const seconds = ms / 1000
  if (seconds < 60) return seconds.toFixed(2)
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${(seconds % 60).toFixed(2).padStart(5, "0")}`
}

/**
 * How the season's fastest relay compares with the cut: "−1.23" under it (a cut matched exactly is
 * "0.00"), "+0.45" over it, null without a relay or a cut time.
 */
export function nationalsRelayMargin(relay: Pick<NationalsRelay, "cutMs" | "best">): string | null {
  if (!relay.best || relay.cutMs == null) return null
  const diff = relay.cutMs - relay.best.timeMs
  if (diff === 0) return "0.00"
  return `${diff > 0 ? "−" : "+"}${formatGap(Math.abs(diff))}`
}

/** Whether the season's fastest relay is at or under the cut. */
export function nationalsRelayMakesCut(relay: Pick<NationalsRelay, "cutMs" | "best">): boolean {
  return !!relay.best && relay.cutMs != null && relay.best.timeMs <= relay.cutMs
}

/** "Gia Ngo, Mia LaVigne, Piper Slorahn, Sara Ukic" */
export function nationalsRelaySwimmers(best: Pick<NationalsRelayBest, "swimmers">): string {
  return best.swimmers.map((swimmer) => swimmer.name || "—").join(", ")
}

/**
 * The relays a gender filter and search show: a gender's own and the mixed relays (all of them for
 * "all"), matching the search by event name or any swimmer's name.
 */
export function filterNationalsRelays(
  relays: NationalsRelay[],
  { gender, query }: { gender: "all" | "F" | "M"; query: string }
): NationalsRelay[] {
  const needle = query.trim().toLowerCase()
  return relays.filter((relay) => {
    if (gender !== "all" && relay.gender !== gender && relay.gender !== "X") return false
    if (!needle) return true
    if (nationalsRelayTitle(relay, true).toLowerCase().includes(needle)) return true
    return relay.best?.swimmers.some((swimmer) => swimmer.name.toLowerCase().includes(needle)) ?? false
  })
}
