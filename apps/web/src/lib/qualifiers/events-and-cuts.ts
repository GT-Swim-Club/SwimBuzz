import { cleanEventName } from "@/lib/meet/meet-event-order"
import { cutTimeLookup } from "@/lib/meet/place-times"
import type { NationalsEventOrder } from "@/lib/qualifiers/nationals-meet"
import type { NationalsCutRow } from "@/lib/qualifiers/nationals-qualifiers"
import { formatDisplayTime, formatTime } from "@/lib/utils"

/** One side (women's or men's) of an Events & Cuts row. */
export type EventsAndCutsSide = {
  /** The event's number at Nationals; null without a Nationals meet. */
  number: number | null
  heats: number | null
  /** Last season's Nationals champion and 24th place times. */
  champion: string | null
  twentyFourth: string | null
  /** This season's Nationals cut. */
  cut: string | null
}

export type EventsAndCutsRow = { event: string; women: EventsAndCutsSide | null; men: EventsAndCutsSide | null }

/**
 * The Nationals page's Events & Cuts, as the qualifiers PDF's order of events draws them: the
 * season's Nationals meet's sessions with last season's champion and 24th place times and this
 * season's cuts, or (no Nationals meet) the standards' events with their cuts alone.
 */
export type EventsAndCuts = {
  /** Session label (null for an order of events without its own sessions, or the cuts-only table). */
  sessions: { label: string | null; rows: EventsAndCutsRow[] }[]
  /** Where the place times are from ("2026 Nationals"): the footnote to the CHAMP and 24TH heads' "*". */
  placeTimesNote: string | null
  /** Whether any row has a number (a Nationals meet's order of events). */
  numbered: boolean
  showPlaceTimes: boolean
  showHeats: boolean
}

/** A cut as the PDF shows it ("25.99"); one given as a note ("QUAL for …") is too long for its cell. */
function cutDisplay(cut: NationalsCutRow): string | null {
  return cut.note?.trim() ? null : formatDisplayTime(formatTime(cut.timeMs))
}

/** A session's own label, not the generic one an order of events with no sessions gets. */
const ownLabel = (label: string) => (label.trim().toLowerCase() === "order of events" ? null : label)

/**
 * `nationals`: the season's Nationals meet's order of events (loadNationalsEventOrder); `cuts`: every
 * cut of the season's standards (both genders, relays included, in table order). Null with neither.
 */
export function buildEventsAndCuts(
  nationals: NationalsEventOrder | null,
  cuts: NationalsCutRow[]
): EventsAndCuts | null {
  if (nationals) {
    const cutTime = cutTimeLookup(
      cuts.flatMap((cut) => {
        const display = cutDisplay(cut)
        return display ? [{ event: cut.event, gender: cut.gender, isRelay: cut.isRelay, display }] : []
      })
    )
    const side = (gender: "F" | "M", event: string, number: number | null, heats: number | undefined) => {
      if (number == null) return null
      const times = nationals.placeTimes?.(gender, event) ?? null
      return {
        number,
        heats: heats ?? null,
        champion: times?.champion ?? null,
        twentyFourth: times?.twentyFourth ?? null,
        cut: cutTime(gender, event),
      }
    }
    const sessions = nationals.order.sessions
      .filter((session) => session.rows.length > 0)
      .map((session) => ({
        label: ownLabel(session.label),
        rows: session.rows.map((row) => ({
          event: cleanEventName(row.event),
          women: side("F", row.event, row.women, row.womenHeats),
          men: side("M", row.event, row.men, row.menHeats),
        })),
      }))
    if (sessions.length > 0) return summarize(sessions, nationals.placeTimesNote)
  }

  // No Nationals meet: the standards' events, women's and men's cuts side by side.
  const rows: EventsAndCutsRow[] = []
  const byEvent = new Map<string, EventsAndCutsRow>()
  for (const cut of cuts) {
    const key = `${cut.isRelay}|${cut.event.trim().toLowerCase()}`
    let row = byEvent.get(key)
    if (!row) {
      row = { event: cleanEventName(cut.event), women: null, men: null }
      byEvent.set(key, row)
      rows.push(row)
    }
    const side = { number: null, heats: null, champion: null, twentyFourth: null, cut: cutDisplay(cut) }
    if (cut.gender === "F") row.women ??= side
    else row.men ??= side
  }
  return rows.length > 0 ? summarize([{ label: null, rows }], null) : null
}

function summarize(sessions: EventsAndCuts["sessions"], placeTimesNote: string | null): EventsAndCuts {
  const sides = sessions.flatMap((session) => session.rows.flatMap((row) => [row.women, row.men]))
  const showPlaceTimes = sides.some((side) => side?.champion || side?.twentyFourth)
  return {
    sessions,
    placeTimesNote: showPlaceTimes ? placeTimesNote : null,
    numbered: sides.some((side) => side?.number != null),
    showPlaceTimes,
    showHeats: sides.some((side) => side?.heats != null),
  }
}
