import type { EventGender, Gender } from "./scoring"

/** Best time by athlete id, then event name. */
export type LegTimes = Record<string, Record<string, number>>

const MEDLEY = ["Back", "Breast", "Fly", "Free"]
const MAX_RELAYS = 4
/** Swimmers tried on each leg of a medley relay (per gender when it's mixed). */
const PER_LEG = 4
/** With no time on record a swimmer counts as a little slower than the slowest who has one. */
const NO_TIME = 1.05

/** The individual event each leg of a relay equals: "200 Medley Relay" is 50 Back, 50 Breast, 50 Fly, 50 Free. */
export function relayLegEvents(event: string): string[] {
  const distance = parseInt(event, 10) / 4
  return /medley/i.test(event) ? MEDLEY.map((stroke) => `${distance} ${stroke}`) : [`${distance} Free`]
}

type Leg = { id: string; gender: Gender; ms: number }

/** Relays guessed from who signed up, fast enough to try for every way of making the teams. */
export type RelayProjection = {
  swimmerIds: Set<string>
  /** The times of the relays these swimmers would make, fastest first. */
  times: (onTeam: (id: string) => boolean) => number[]
}

export function projectRelays(
  event: { event: string; gender: EventGender },
  swimmers: readonly { id: string; gender: Gender }[],
  times: LegTimes
): RelayProjection {
  const mixed = event.gender === "X"
  const legEvents = relayLegEvents(event.event)
  // Fastest first for each leg.
  const legs = legEvents.map((name): Leg[] => {
    const known = swimmers.flatMap((s) => (times[s.id]?.[name] != null ? [{ gender: s.gender, ms: times[s.id][name] }] : []))
    const slowest = (gender: Gender) => {
      const own = known.filter((k) => k.gender === gender)
      return Math.max(0, ...(own.length > 0 ? own : known).map((k) => k.ms)) || parseInt(name, 10) * 800
    }
    const untimed = { F: slowest("F") * NO_TIME, M: slowest("M") * NO_TIME }
    return swimmers
      .map((s) => ({ id: s.id, gender: s.gender, ms: times[s.id]?.[name] ?? untimed[s.gender] }))
      .sort((a, b) => a.ms - b.ms || a.id.localeCompare(b.id))
  })

  function freeRelays(onTeam: (id: string) => boolean): number[] {
    const team = legs[0].filter((leg) => onTeam(leg.id))
    const lines = mixed ? (["F", "M"] as const).map((g) => team.filter((leg) => leg.gender === g)) : [team]
    const each = 4 / lines.length
    const count = Math.min(MAX_RELAYS, ...lines.map((line) => Math.floor(line.length / each)))
    return Array.from({ length: count }, (_, i) =>
      lines.reduce((sum, line) => sum + line.slice(i * each, (i + 1) * each).reduce((n, leg) => n + leg.ms, 0), 0)
    )
  }

  function medleyRelays(onTeam: (id: string) => boolean): number[] {
    const left = legs.map((leg) => leg.filter((s) => onTeam(s.id)))
    const women = left[0].filter((s) => s.gender === "F").length
    const men = left[0].length - women
    const count = Math.min(MAX_RELAYS, mixed ? Math.min(Math.floor(women / 2), Math.floor(men / 2)) : Math.floor(left[0].length / 4))
    const used = new Set<string>()
    const out: number[] = []
    while (out.length < count) {
      const options = left.map((leg) => {
        const free = leg.filter((s) => !used.has(s.id))
        if (!mixed) return free.slice(0, PER_LEG)
        return [...free.filter((s) => s.gender === "F").slice(0, PER_LEG), ...free.filter((s) => s.gender === "M").slice(0, PER_LEG)].sort(
          (a, b) => a.ms - b.ms
        )
      })
      // The least the legs from here on could take.
      const least = [0, 0, 0, 0, 0]
      for (let i = 3; i >= 0; i--) least[i] = least[i + 1] + options[i][0].ms
      let best = Infinity
      let lineup: string[] = []
      const chosen: string[] = []
      const pick = (leg: number, total: number, womenOn: number) => {
        if (leg === 4) {
          best = total
          lineup = [...chosen]
          return
        }
        for (const s of options[leg]) {
          if (total + s.ms + least[leg + 1] >= best) break
          if (chosen.includes(s.id)) continue
          const nowWomen = womenOn + (s.gender === "F" ? 1 : 0)
          if (mixed && (nowWomen > 2 || leg + 1 - nowWomen > 2)) continue
          chosen.push(s.id)
          pick(leg + 1, total + s.ms, nowWomen)
          chosen.pop()
        }
      }
      pick(0, 0, 0)
      if (lineup.length === 0) break
      for (const id of lineup) used.add(id)
      out.push(best)
    }
    return out.sort((a, b) => a - b)
  }

  return { swimmerIds: new Set(swimmers.map((s) => s.id)), times: legEvents.length > 1 ? medleyRelays : freeRelays }
}
