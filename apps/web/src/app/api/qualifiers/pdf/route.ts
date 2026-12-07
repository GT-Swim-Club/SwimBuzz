import { NextResponse } from "next/server"
import {
  athletePreferredName,
  attachmentDisposition,
  formatSeasonLabel,
  nationalsQualifiersPdfFilename,
  nationalsQualifiersTitle,
} from "@swimbuzz/shared"
import { getSession } from "@/lib/auth/session"
import { parseSeason } from "@/lib/season"
import { compareSwimEvents } from "@/lib/swim/swim-parse"
import { computeNationalsQualifiers, parseNationalsCourse } from "@/lib/qualifiers/nationals-qualifiers"
import {
  eventGroupTitle,
  lastNationalsPlaceLabel,
  lastNationalsRankLabel,
  parseQualifierGender,
  qualifierMarginLabel,
  selectQualifierView,
} from "@/lib/qualifiers/qualifier-events"
import { buildQualifiersPdf, type QualifiersPdfSection } from "@/lib/qualifiers/qualifiers-pdf"
import { loadNationalsEventOrder, loadNationalsIconPng } from "@/lib/qualifiers/nationals-meet"
import { cutTimeLookup } from "@/lib/meet/place-times"
import { formatDisplayTime, formatTime } from "@/lib/utils"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** The PDF's details line, in title case: "30 Qualifiers · 80 Total Cuts". */
const qualifiersLabel = (count: number) => `${count} ${count === 1 ? "Qualifier" : "Qualifiers"}`
const cutsLabel = (count: number) => `${count} Total ${count === 1 ? "Cut" : "Cuts"}`

/** "Nov 7, 2026" → "Nov 7": every qualifying swim is from the one season, so the year says nothing. */
const shortDate = (date: string | null | undefined) => (date ? date.replace(/,\s*\d{4}$/, "") : "—")

/**
 * Nationals qualifiers as a PDF, as the page shows them: `season` (and `course`, default SCY),
 * `gender` (M/F, else both), `group=event` (else by athlete) and the search `q`, under the season's
 * Nationals meet's full order of events (whatever the filters) with last season's Nationals
 * champion and 24th place times. Anyone signed in
 * can see the qualifiers, so anyone can export them.
 */
export async function GET(req: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const url = new URL(req.url)
  const season = parseSeason(url.searchParams.get("season"))
  if (!season) return NextResponse.json({ error: "Valid season is required" }, { status: 400 })
  const course = parseNationalsCourse(url.searchParams.get("course")) ?? undefined
  const gender = parseQualifierGender(url.searchParams.get("gender"))
  const byEvent = url.searchParams.get("group") === "event"
  const query = url.searchParams.get("q")?.trim() ?? ""

  const [{ set, qualifiers, lastNationalsYear, cuts }, nationalsOrder, iconPng] = await Promise.all([
    computeNationalsQualifiers({ season, course, includeRelays: false }),
    loadNationalsEventOrder(season),
    loadNationalsIconPng(season),
  ])
  const events = [...new Set(qualifiers.flatMap((athlete) => athlete.events.map((e) => e.event)))]
  const eventRank = Object.fromEntries(events.sort(compareSwimEvents).map((event, index) => [event, index]))
  const { base, athletes, eventGroups } = selectQualifierView(qualifiers, { gender, query, byEvent, eventRank })
  const showGender = gender === "all"

  const sections: QualifiersPdfSection[] = byEvent
    ? eventGroups.map((group) => ({
        title: eventGroupTitle(group, showGender),
        eventNumber: group.eventNumber,
        meta: group.cut,
        rows: group.swims.map(({ athlete, swim }) => ({
          lead: athletePreferredName(athlete),
          time: swim.time,
          margin: qualifierMarginLabel(swim),
          place: lastNationalsPlaceLabel(swim),
          meet: swim.meetName || "—",
          date: shortDate(swim.date),
        })),
      }))
    : athletes.map((athlete) => ({
        title: athletePreferredName(athlete),
        rows: athlete.events.map((swim) => ({
          lead: swim.event,
          eventNumber: swim.eventNumber,
          time: swim.time,
          margin: qualifierMarginLabel(swim),
          place: lastNationalsPlaceLabel(swim),
          meet: swim.meetName || "—",
          date: shortDate(swim.date),
        })),
      }))

  const seasonLabel = formatSeasonLabel(season)
  const cutCount = base.reduce((sum, athlete) => sum + athlete.events.length, 0)
  const details = [
    gender === "F" ? "Women" : gender === "M" ? "Men" : null,
    qualifiersLabel(base.length),
    cutsLabel(cutCount),
    query ? `Search “${query}”` : null,
  ]
    .filter(Boolean)
    .join(" · ")
  const emptyMessage = !set
    ? `No Nationals standards for ${seasonLabel} yet.`
    : query
      ? `No qualifiers match “${query}”.`
      : `No athletes have an individual Nationals cut in ${seasonLabel} yet.`

  const doc = buildQualifiersPdf({
    title: nationalsQualifiersTitle(season),
    details,
    sections,
    emptyMessage,
    eventOrder: nationalsOrder?.order ?? null,
    placeTimes: nationalsOrder?.placeTimes ?? null,
    // Every event's cut, both sides, whatever the filters (the order of events is shown whole).
    // A cut given as a note ("QUAL for 4x100 Free Relay") leaves its cell blank: too long for it.
    cutTime: cutTimeLookup(
      cuts
        .filter((cut) => !cut.note?.trim())
        .map((cut) => ({
          event: cut.event,
          gender: cut.gender,
          isRelay: cut.isRelay,
          display: formatDisplayTime(formatTime(cut.timeMs)),
        }))
    ),
    placeTimesNote: nationalsOrder?.placeTimesNote ?? null,
    rankLabel: lastNationalsYear ? lastNationalsRankLabel(lastNationalsYear) : null,
    rankNote: lastNationalsYear ? `${lastNationalsYear} Nationals Prelims` : null,
    iconPng,
    groupLabel: byEvent ? "Event" : "Athlete",
    leadLabel: byEvent ? "Athlete" : "Event",
  })
  const bytes = new Uint8Array(doc.output("arraybuffer"))

  return new NextResponse(bytes, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": attachmentDisposition(nationalsQualifiersPdfFilename(season)),
      "Cache-Control": "no-store",
    },
  })
}
