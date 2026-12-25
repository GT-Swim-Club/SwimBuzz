/**
 * Roster summary PDF export. Each client sends the view it is showing (view mode, filters and
 * search already applied) as sections of rows; the server only lays them out, so web and mobile
 * share one renderer without the server re-deriving either client's view.
 */

import { meetFileName } from "./format"
import type { IconName } from "./icons"
import type { MeetHighlights, MeetRecord, MeetWin, NewNationalsCut, StatCounter, TopScorer } from "./meet-highlights"
import { formatOrdinal } from "./team-scores"
import type { TeamPillTone } from "./result-teams"

export type RosterSummaryPdfResult =
  | {
      kind: "done"
      time?: string
      /** DQ / NS / … when there's no time. */
      status?: string
      /** Result minus seed, e.g. "-1.23". */
      delta?: string | null
      place?: number
      /** Points scored, in a column after the place ("20") when any row in the export has them. */
      points?: number
      /** Top-three finals finish — drawn as a medal-tinted place. */
      podium?: boolean
      /** No place column: the time runs to the row's edge (the place leads the row instead). */
      placeless?: boolean
    }
  | { kind: "seed"; seed: string; seedRank?: number; placeless?: boolean }
  /** Plain right-aligned text (roster list: "4 events · Women"). */
  /** `strong` sets it like a time (bold, full ink) — a top scorer's points. */
  | { kind: "text"; text: string; strong?: boolean }
  | { kind: "none"; placeless?: boolean }

/** One of an athlete's new Nationals cuts, a line under their name: "100 Free  -0.37  51.02  51.39" (the cut last). */
export type RosterSummaryPdfCut = { event: string; time: string; cut: string; delta: string }

/** One interval split of an individual swim: the time over the stretch ending at `distance`. */
export type RosterSummaryPdfSplit = { distance: number; time: string }

export type RosterSummaryPdfRow = {
  /** A subsection's heading ("Women") between a section's rows — only its label is drawn. */
  subheading?: boolean
  eventNumber?: number
  /** A podium place leading the row in place of a badge ("1st"), medal-tinted like an event's place. */
  place?: number
  label: string
  /**
   * The label spelled out ("200 Medley Relay B" for "200 Medley B"), drawn instead when it fits on
   * the line with the sub — as it does with no heat & lane crowding it.
   */
  fullLabel?: string
  /** Set after the label in parentheses and lighter type: a relay athlete's leg ("4th" → "(4th)"). */
  labelNote?: string
  /** A small caps pill after the label (and its note): the athlete's or relay's team ("Gold"). */
  team?: string
  /** The team pill's color. */
  teamTone?: TeamPillTone
  /** The round, right after the label ("Finals") — the PDF and PNG set it in gold caps. */
  round?: string
  /** Small text right after the label and round (result tags, badges). */
  sub?: string
  /** Second line: round / team, already filtered by the viewer's row toggles. */
  meta?: string
  /** Heat & lane column, compact ("H2 of 4 · L5"); left out when the viewer hides heat & lane. */
  heatLane?: string
  /** Start time, under the heat & lane in the same column ("11:38 AM"). */
  startTime?: string
  /** Relay legs in order. */
  legs?: string[]
  /** Each leg's split, drawn beside its name ("" when unknown), in the same order as `legs`. */
  legSplits?: string[]
  /**
   * Each leg's own interval splits within the leg (the 50s of a 100 leg), already formatted, in the
   * same order as `legs` (empty for a leg without them) — drawn on a line under the leg's name.
   * Only results that time every 50 of a longer leg carry them (400/800 relays).
   */
  legSubSplits?: string[][]
  /**
   * An individual swim's interval splits — or, on a relay athlete's row, their leg's own 50s —
   * drawn as aligned columns of times under the row.
   */
  splits?: RosterSummaryPdfSplit[]
  /** An athlete's new Nationals cuts, a line each under their name (the cuts sections only). */
  cuts?: RosterSummaryPdfCut[]
  /** Right-hand column; left out, the row has none (mobile rows are just a title and subtitle). */
  result?: RosterSummaryPdfResult
  /** A line under the result's time, right-aligned with it: a relay athlete's split ("20.05"). */
  resultNote?: string
}

export type RosterSummaryPdfSection = {
  title: string
  /** A small caps pill after the title: the athlete's team ("Gold"), by athlete. */
  team?: string
  /** The team pill's color. */
  teamTone?: TeamPillTone
  /** An event's only round after its title ("Timed Finals"), named once for its rows — in gold caps like a row's. */
  sub?: string
  eventNumber?: number
  /** An icon in the title's badge in place of an event number (a highlights export's sections). */
  icon?: IconName
  rows: RosterSummaryPdfRow[]
}

/** The section without its place column when none of its rows has a place or seed rank to put there. */
export function withoutEmptyPlaceColumn(section: RosterSummaryPdfSection): RosterSummaryPdfSection {
  const hasPlace = section.rows.some(
    ({ result }) =>
      (result?.kind === "done" && result.place != null) || (result?.kind === "seed" && result.seedRank != null)
  )
  if (hasPlace) return section
  return {
    ...section,
    rows: section.rows.map((row) =>
      row.result && row.result.kind !== "text" ? { ...row, result: { ...row.result, placeless: true } } : row
    ),
  }
}

export type RosterSummaryPdfRequest = {
  /** The gold heading under the meet name, e.g. "Heats by Athlete · Women". */
  heading?: string
  sections: RosterSummaryPdfSection[]
  /**
   * Let any section continue in the next column or page under a "(cont.)" title (by-event lists),
   * rather than keeping each one that fits in a column whole.
   */
  splitSections?: boolean
  /**
   * Draw the meet's order of events above the sections (Entries and Heats exports), narrowed to
   * the packet session the view is filtered to, if any. The PDF only — the PNG and text skip it.
   */
  orderOfEvents?: { session?: string }
  /**
   * The meet's highlights (the highlights export): the carousel's counters as tiles under the
   * header, then its top scorers, top performances and new Nationals cuts as sections. The PDF and
   * PNG only — the text skips it.
   */
  highlights?: RosterSummaryHighlights
  /** Shrink the PDF until it fits on one page (the highlights export). */
  fitOnePage?: boolean
}

export type RosterSummaryHighlights = {
  counters: StatCounter[]
  newNationalsCuts: NewNationalsCut[]
  topScorers: TopScorer[]
  wins: MeetWin[]
  records: MeetRecord[]
  /**
   * At a meet with several of our teams (an intrasquad), each team's tiles and lists, drawn as a
   * section per team under the team score tiles in `counters` (the lists above are then empty).
   */
  teams?: RosterSummaryTeamHighlights[]
}

/** One team's part of a highlights export: a heading ("GOLD"), its tiles, then its lists. */
export type RosterSummaryTeamHighlights = Omit<RosterSummaryHighlights, "teams"> & { team: string }

export const ROSTER_SUMMARY_PDF_LIMITS = {
  sections: 500,
  rows: 5000,
  legs: 8,
  /** Every 25 of a 1650. */
  splits: 66,
  text: 200,
  counters: 40,
  newNationalsCuts: 300,
  topScorers: 20,
  wins: 300,
  records: 60,
  /** Our teams at one meet (an intrasquad's sides). */
  teams: 4,
} as const

/**
 * What the roster summary is called for where the meet is: "Entries" until a heat sheet is in,
 * "Heats" once one is, "Results" once results are posted.
 */
export function rosterSummaryTitle({
  hasHeatSheet,
  hasResults,
}: {
  hasHeatSheet: boolean
  hasResults: boolean
}): "Entries" | "Heats" | "Results" {
  if (hasResults) return "Results"
  return hasHeatSheet ? "Heats" : "Entries"
}

// ---- relay leg sub-splits ----------------------------------------------------
// Shared by the web and mobile roster summaries and their PNG/PDF exports, so a relay leg reads the
// same everywhere: "2nd - 49.20 (23.83 · 25.37)" under an athlete, and the times alone on a line
// under the swimmer's name in an event's list of legs.

/** Sub-splits drawn per leg, at most (an 800 relay's 200 leg has four 50s). */
export const RELAY_LEG_SUB_SPLITS_MAX = 8

/**
 * A relay leg's interval splits within the leg (`{distance, splitTime}` as stored on a relay
 * swimmer), in distance order and formatted with `format`, leaving out missing ones ("No Data").
 * Empty unless there are at least two: one would just be the leg's split again.
 */
export function relayLegSubSplitTimes(
  splits: ReadonlyArray<{ distance: number; splitTime?: string | null }> | null | undefined,
  format: (time: string) => string = (time) => time
): string[] {
  return relayLegSubSplitList(splits, format).map((s) => s.time)
}

/**
 * The same sub-splits with their distances, as a row's `splits` carries them — so a relay
 * athlete's leg sets its 50s in the PDF's split columns like an individual swim's.
 */
export function relayLegSubSplitList(
  splits: ReadonlyArray<{ distance: number; splitTime?: string | null }> | null | undefined,
  format: (time: string) => string = (time) => time
): RosterSummaryPdfSplit[] {
  const list = [...(splits ?? [])]
    .filter((s) => Number.isFinite(s.distance) && s.distance > 0 && /\d/.test(s.splitTime ?? ""))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, RELAY_LEG_SUB_SPLITS_MAX)
    .map((s) => ({ distance: s.distance, time: format(String(s.splitTime).trim()) }))
  return list.length > 1 ? list : []
}

/**
 * A relay athlete's leg sub-splits as the PNG sets them, one run on the line under the label
 * ("23.83 · 25.37"); "" for any other row (the PNG leaves an individual swim's splits out).
 */
export function rosterSummaryRowLegSubSplitsText(row: RosterSummaryPdfRow): string {
  if (!row.labelNote || row.legs?.length) return ""
  return relayLegSubSplitsText((row.splits ?? []).map((s) => s.time))
}

/** A leg's sub-splits as one run of times: "23.83 · 25.37" ("" without any). */
export function relayLegSubSplitsText(times: readonly string[] | null | undefined): string {
  return (times ?? []).filter(Boolean).join(" · ")
}

/** A relay leg as an ordinal: 1 → "1st", 4 → "4th". */
export function relayLegOrdinal(leg: number): string {
  return formatOrdinal(leg)
}

/**
 * The leg an athlete swam on a relay with its split and, when the results time every 50 of the
 * leg, its sub-splits: "2nd - 49.20 (23.83 · 25.37)", "4th - 20.05", "1st"; or "Split 20.05"
 * when the leg number is unknown.
 */
export function relayLegLabel(
  leg: number | null | undefined,
  split?: string | null,
  subSplits?: readonly string[] | null
): string | null {
  const sub = split ? relayLegSubSplitsText(subSplits) : ""
  const time = split ? `${split}${sub ? ` (${sub})` : ""}` : ""
  if (leg) return `${relayLegOrdinal(leg)}${time ? ` - ${time}` : ""}`
  return time ? `Split ${time}` : null
}

/** The heading's view and filters, minus any search: "Heats by Event (Sunday Finals, Women)". */
export function rosterSummaryPdfLabel(request?: RosterSummaryPdfRequest): string {
  const [view, ...filters] = (request?.heading ?? "")
    .split(" · ")
    .filter((part) => part && !part.startsWith("“"))
  return view ? `${view}${filters.length ? ` (${filters.join(", ")})` : ""}` : "Entries"
}

/** "Heats by Event (Women) - CCS Southern Regionals.pdf", "Roster - CCS Southern Regionals.png". */
export function rosterSummaryPdfFilename(
  meetName: string,
  request?: RosterSummaryPdfRequest,
  ext: "pdf" | "png" = "pdf"
): string {
  return meetFileName(rosterSummaryPdfLabel(request), meetName, ext)
}

/**
 * The highlights card's export (PDF and PNG): the meet's highlights on one page under a
 * "Highlights" heading, without the full standings.
 */
export function meetHighlightsExportRequest(highlights: MeetHighlights): RosterSummaryPdfRequest {
  const teams = highlights.teams ?? []
  return {
    heading: "Highlights",
    sections: [],
    fitOnePage: true,
    highlights:
      teams.length > 1
        ? {
            // The team score cards stay meet-wide; everything else is each team's.
            counters: highlights.counters.filter((c) => c.page === "teamScores"),
            newNationalsCuts: [],
            topScorers: [],
            wins: [],
            records: [],
            teams: teams.map((team) => ({
              team: team.team,
              counters: team.counters,
              newNationalsCuts: team.newNationalsCuts,
              topScorers: team.topScorers,
              wins: team.wins,
              records: team.records,
            })),
          }
        : {
            counters: highlights.counters,
            newNationalsCuts: highlights.newNationalsCuts ?? [],
            topScorers: highlights.topScorers ?? [],
            wins: highlights.wins ?? [],
            records: highlights.records ?? [],
          },
  }
}

/**
 * A highlights export's "New Nationals Cuts" section, a Women then a Men subsection: a row per
 * athlete, in the order the cuts come (by last name), with each of their new cuts on a line under it.
 */
export function rosterSummaryCutsSections(request: RosterSummaryPdfRequest): RosterSummaryPdfSection[] {
  const cuts = request.highlights?.newNationalsCuts ?? []
  const rows: RosterSummaryPdfRow[] = []
  for (const [gender, label] of [["F", "Women"], ["M", "Men"]] as const) {
    const byAthlete = new Map<string, { athleteName: string; lines: RosterSummaryPdfCut[] }>()
    for (const cut of cuts) {
      if (cut.gender !== gender) continue
      const key = cut.athleteId ?? cut.athleteName
      const athlete = byAthlete.get(key) ?? { athleteName: cut.athleteName, lines: [] }
      athlete.lines.push({ event: cut.event, time: cut.time, cut: cut.cut, delta: cut.delta })
      byAthlete.set(key, athlete)
    }
    if (byAthlete.size === 0) continue
    rows.push({ label, subheading: true })
    // In the order the cuts come (by last name).
    for (const { athleteName, lines } of byAthlete.values()) rows.push({ label: athleteName, cuts: lines })
  }
  return rows.length > 0 ? [{ title: "New Nationals Cuts", icon: "stopwatch", rows }] : []
}

const GENDER_LABELS = { F: "Women", M: "Men", X: "Mixed" } as const

/** A highlights export's "Top Individual Scorers" section: the top five (and ties), ranked in the badge. */
function topScorersSection(request: RosterSummaryPdfRequest): RosterSummaryPdfSection[] {
  const scorers = request.highlights?.topScorers ?? []
  if (scorers.length === 0) return []
  return [
    {
      title: "Top Individual Scorers",
      icon: "trophy",
      rows: scorers.map((scorer) => ({
        eventNumber: scorer.rank,
        label: scorer.athleteName,
        meta: `${scorer.events} scoring ${scorer.events === 1 ? "event" : "events"}`,
        result: { kind: "text", text: `${scorer.points} pts`, strong: true },
      })),
    },
  ]
}

/**
 * A highlights export's "Top Performances" section: podium finishes, women's and men's together — a
 * swimmer with the event under their name, a relay by its event with its swimmers under it.
 */
function topPerformancesSection(request: RosterSummaryPdfRequest): RosterSummaryPdfSection[] {
  const wins = request.highlights?.wins ?? []
  if (wins.length === 0) return []
  return [
    {
      title: "Top Performances",
      icon: "medal",
      rows: wins.map((win) => {
        // The place leads the row, medal-tinted like an event's place.
        const result: RosterSummaryPdfResult = { kind: "done", time: win.time, delta: win.delta ?? null, placeless: true }
        const event = `${GENDER_LABELS[win.gender]} ${win.event}`
        return win.athleteName
          ? { place: win.place, label: win.athleteName, meta: event, result }
          : { place: win.place, label: event, legs: win.legs?.length ? win.legs : undefined, result }
      }),
    },
  ]
}

/**
 * A highlights export's "GTSC Records" section, women's, men's then mixed in event order: the holder
 * (or a relay by its event, swimmers under it), the new time, and the record it broke.
 */
function recordsSection(request: RosterSummaryPdfRequest): RosterSummaryPdfSection[] {
  const records = request.highlights?.records ?? []
  if (records.length === 0) return []
  return [
    {
      title: "GTSC Records",
      icon: "award",
      rows: records.map((record): RosterSummaryPdfRow => {
        const event = `${GENDER_LABELS[record.gender]} ${record.event}`
        // The year before the holder, so a long line loses the end of a name, not the year.
        const previous = record.previous
          ? `Prev ${record.previous.time} (${record.previous.year})${record.previous.holder ? `, ${record.previous.holder}` : ""}`
          : undefined
        const result: RosterSummaryPdfResult = { kind: "text", text: record.time, strong: true }
        if (record.swimmers.length > 1) return { label: event, meta: previous, legs: record.swimmers, result }
        const holder = record.swimmers[0] || "–"
        return {
          label: record.leadoff ? `${holder} (R)` : holder,
          meta: [event, previous].filter(Boolean).join(" · "),
          result,
        }
      }),
    },
  ]
}

/** A highlights export's sections under its tiles: top scorers, top performances, GTSC records, then new Nationals cuts. */
export function rosterSummaryHighlightSections(request: RosterSummaryPdfRequest): RosterSummaryPdfSection[] {
  return [
    ...topScorersSection(request),
    ...topPerformancesSection(request),
    ...recordsSection(request),
    ...rosterSummaryCutsSections(request),
  ]
}

/** One team's list sections in a highlights export, like rosterSummaryHighlightSections for the meet. */
export function rosterSummaryTeamHighlightSections(team: RosterSummaryTeamHighlights): RosterSummaryPdfSection[] {
  return rosterSummaryHighlightSections({ sections: [], highlights: team })
}

/** The sections an image or PDF of the request draws: any highlight sections, then the rest. */
export function rosterSummaryExportSections(request: RosterSummaryPdfRequest): RosterSummaryPdfSection[] {
  return [...rosterSummaryHighlightSections(request), ...request.sections]
}
