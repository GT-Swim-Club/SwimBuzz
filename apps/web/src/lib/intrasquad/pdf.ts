import { jsPDF } from "jspdf"
import { formatPoints, meetFileName, MEET_HEADER, teamPillTones, type IntrasquadEventItem, type IntrasquadState, type MeetHeaderDetails } from "@swimbuzz/shared"
import { eventGenderWord } from "@swimbuzz/shared"
import {
  drawMeetPdfDetails,
  drawUnofficialPdfBadge,
  HELVETICA_CAP_HEIGHT,
  semiboldText,
  splitMeetPdfTitle,
  TEAM_PILL,
  TEAM_PILL_COLORS,
  unofficialPdfBadgeReserve,
} from "@/lib/meet/meet-pdf-details"
import { formatTime } from "@/lib/utils"
import {
  MAX_WATCHES,
  entryTime,
  eventEntries,
  type EventEntry,
  eventLanes,
  eventResults,
  heatCount,
  indexState,
  type LaneRow,
  postedTotals,
  seedRanks,
  splitDistances,
  swumEvents,
  teamName,
} from "@swimbuzz/shared/intrasquad"

export const INTRASQUAD_PDFS = {
  psych: "Psych Sheet",
  heats: "Heat Sheet",
  timers: "Timer Sheets",
  results: "Results",
} as const
export type IntrasquadPdfKind = keyof typeof INTRASQUAD_PDFS

export type IntrasquadPdfInput = {
  kind: IntrasquadPdfKind
  meetName: string
  details: MeetHeaderDetails
  /** Meet icon as a square PNG (logo fitted whole), or null to leave it out. */
  iconPng: Uint8Array | null
  state: IntrasquadState
}

type RGB = [number, number, number]

// Light-theme brand tokens (variables.css); the PDFs are always printed on white.
const ACCENT: RGB = [140, 107, 56]
const ACCENT_BORDER: RGB = [203, 188, 165]
const ACCENT_BG: RGB = [244, 240, 235]
const INK: RGB = [31, 31, 31]
const INK_SECONDARY: RGB = [89, 89, 89]
const INK_TERTIARY: RGB = [140, 140, 140]
const BORDER: RGB = [234, 234, 234]
/** Boxes to write in: dark enough to photocopy. */
const WRITE_BORDER: RGB = [140, 140, 140]

/** CSS px → PDF pt at 96dpi. */
const px = (n: number) => n * 0.75

const M = {
  margin: px(40),
  columnGap: px(24),
  blockGap: px(12),
  titleSize: px(26),
  titleLh: px(31),
  headerGap: px(20),
  eventHeight: px(28),
  badgeSize: px(20),
  badgeText: px(10.5),
  eventSize: px(14),
  heatHeight: px(20),
  heatSize: px(9),
  rowHeight: px(20),
  legHeight: px(14),
  rowSize: px(12),
  smallSize: px(9.5),
}

/** A piece of a flowing column: never split across columns. */
type Block = {
  height: number
  gap?: number
  /** The event this carries on: its title is repeated, "(cont.)", when this starts a column. */
  continues?: IntrasquadEventItem
  draw: (x: number, y: number, width: number) => void
}

const FOOTER_SIZE = px(9)

export function intrasquadPdfFilename(kind: IntrasquadPdfKind, meetName: string): string {
  return meetFileName(INTRASQUAD_PDFS[kind], meetName, "pdf")
}

export function buildIntrasquadPdf({ kind, meetName, details, iconPng, state }: IntrasquadPdfInput): jsPDF {
  const doc = new jsPDF({ unit: "pt", format: "letter" })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const left = M.margin
  const right = pageWidth - M.margin
  const bottom = pageHeight - M.margin
  const { names } = indexState(state)
  const hasTeams = state.swimmers.some((s) => s.team != null)
  doc.setProperties({ title: meetFileName(INTRASQUAD_PDFS[kind], meetName), author: "SwimBuzz", creator: "SwimBuzz" })

  function type(style: "normal" | "bold", size: number, color: RGB = INK) {
    doc.setFont("helvetica", style)
    doc.setFontSize(size)
    doc.setTextColor(...color)
  }
  function fit(text: string, maxWidth: number): string {
    if (doc.getTextWidth(text) <= maxWidth) return text
    let cut = text
    while (cut.length > 0 && doc.getTextWidth(`${cut}…`) > maxWidth) cut = cut.slice(0, -1)
    return `${cut.trimEnd()}…`
  }
  const middle = (top: number, height: number, size: number) => top + height / 2 + size * 0.35
  function rule(x: number, y: number, width: number, color: RGB = BORDER) {
    doc.setDrawColor(...color)
    doc.setLineWidth(0.75)
    doc.line(x, y, x + width, y)
  }

  /** The meet header every export shares: icon, gold heading, name, then date and location. */
  function drawHeader(heading: string): number {
    const eyebrow = M.titleSize * MEET_HEADER.eyebrowSize
    const detailSize = M.titleSize * MEET_HEADER.detailsSize
    const above = M.titleSize * MEET_HEADER.gapAboveTitle
    const below = M.titleSize * MEET_HEADER.gapBelowTitle
    const overshoot = M.titleSize * MEET_HEADER.iconOvershoot
    type("bold", M.titleSize)
    const reserve = details.unofficial ? unofficialPdfBadgeReserve(doc, M.titleSize) : 0
    const split = (x: number) => {
      type("bold", M.titleSize)
      return splitMeetPdfTitle(doc, meetName, right - x, reserve)
    }
    const height = (lines: number) =>
      (eyebrow + M.titleSize + detailSize) * HELVETICA_CAP_HEIGHT + above + below + (lines - 1) * M.titleLh
    let icon = 0
    let lines = split(left)
    if (iconPng) {
      icon = height(lines.length) + overshoot * 2
      for (let pass = 0; pass < 4; pass++) {
        const next = split(left + icon + M.titleSize * MEET_HEADER.iconGap)
        const settled = next.length === lines.length
        lines = next
        icon = height(lines.length) + overshoot * 2
        if (settled) break
      }
      try {
        doc.addImage(iconPng, "PNG", left, M.margin - overshoot, icon, icon, "meet-icon", "FAST")
      } catch {
        icon = 0
        lines = split(left)
      }
    }
    const x = icon ? left + icon + M.titleSize * MEET_HEADER.iconGap : left
    let baseline = M.margin + eyebrow * HELVETICA_CAP_HEIGHT
    type("bold", eyebrow, ACCENT)
    doc.text(heading.toUpperCase(), x, baseline, { charSpace: px(1.5) })
    type("bold", M.titleSize)
    baseline += above + M.titleSize * HELVETICA_CAP_HEIGHT
    lines.forEach((line, i) => {
      if (i > 0) baseline += M.titleLh
      doc.text(line, x, baseline)
    })
    if (details.unofficial) drawUnofficialPdfBadge(doc, lines[lines.length - 1] ?? "", x, baseline, M.titleSize)
    baseline += below + detailSize * HELVETICA_CAP_HEIGHT
    drawMeetPdfDetails(doc, details, x, baseline, right - x, detailSize, INK_SECONDARY)
    return baseline + M.headerGap
  }

  /** An event's number in the gold badge the other exports use, then its name. */
  function drawEventTitle(event: IntrasquadEventItem, x: number, top: number, width: number, continued = false) {
    type("bold", M.badgeText)
    const badge = Math.max(M.badgeSize, doc.getTextWidth(String(event.number)) + px(8))
    const badgeTop = top + (M.eventHeight - M.badgeSize) / 2
    doc.setDrawColor(...ACCENT_BORDER)
    doc.setFillColor(...ACCENT_BG)
    doc.setLineWidth(0.75)
    doc.roundedRect(x, badgeTop, badge, M.badgeSize, M.badgeSize / 2, M.badgeSize / 2, "FD")
    type("bold", M.badgeText, ACCENT)
    doc.text(String(event.number), x + badge / 2, middle(badgeTop, M.badgeSize, M.badgeText), { align: "center" })
    const nameX = x + badge + px(8)
    const baseline = middle(top, M.eventHeight, M.eventSize)
    const suffix = continued ? " (cont.)" : ""
    type("normal", M.eventSize, INK_SECONDARY)
    const suffixWidth = doc.getTextWidth(suffix)
    type("bold", M.eventSize)
    const title = fit(`${eventGenderWord(event.gender)} ${event.event}`, x + width - nameX - suffixWidth)
    const titleWidth = doc.getTextWidth(title)
    doc.text(title, nameX, baseline)
    if (suffix) {
      type("normal", M.eventSize, INK_SECONDARY)
      doc.text(suffix, nameX + titleWidth, baseline)
    }
    rule(x, top + M.eventHeight, width, ACCENT_BORDER)
  }

  const legNames = (entry: EventEntry) => (entry.relay?.legs ?? []).map((id) => names.get(id) ?? "")
  const rowHeight = (entry: EventEntry | null) => M.rowHeight + (entry?.relay ? M.legHeight * 2 : 0)

  /** One line of a sheet: lane or place, name, team, time — a relay's swimmers on two lines beneath. */
  /** A team's pill in its color, as on the meet page, ending at `right`; returns its width. */
  function drawTeamPill(team: 1 | 2 | null, right: number, baseline: number): number {
    const name = teamName(state, team)
    if (!name) return 0
    type("bold", TEAM_PILL.size)
    const label = fit(name.toUpperCase(), px(64))
    const width = doc.getTextWidth(label) + (label.length - 1) * TEAM_PILL.charSpace + TEAM_PILL.padX * 2
    const colors = TEAM_PILL_COLORS[teamPillTones([state.settings.teamOne, state.settings.teamTwo])[name] ?? "gold"]
    const center = baseline - (M.rowSize * HELVETICA_CAP_HEIGHT) / 2
    doc.setFillColor(...colors.fill)
    doc.setDrawColor(...colors.border)
    doc.setLineWidth(0.5)
    doc.roundedRect(right - width, center - TEAM_PILL.height / 2, width, TEAM_PILL.height, TEAM_PILL.height / 2, TEAM_PILL.height / 2, "FD")
    doc.setTextColor(...colors.text)
    doc.text(label, right - width + TEAM_PILL.padX, center + (TEAM_PILL.size * HELVETICA_CAP_HEIGHT) / 2, { charSpace: TEAM_PILL.charSpace })
    return width
  }

  function drawRow(
    row: { mark: string; entry: EventEntry | null; time: string; points?: string },
    x: number,
    top: number,
    width: number
  ) {
    const { entry } = row
    const baseline = middle(top, M.rowHeight, M.rowSize)
    const nameX = x + px(24)
    type("bold", M.rowSize, ACCENT)
    doc.text(row.mark, x + px(14), baseline, { align: "right" })
    if (!entry) return
    const pointsWidth = row.points != null ? px(34) : 0
    if (row.points) {
      type("normal", M.rowSize, INK_SECONDARY)
      doc.text(row.points, x + width, baseline, { align: "right" })
    }
    type("normal", M.rowSize)
    semiboldText(doc, row.time, x + width - pointsWidth, baseline, "right")
    // Fixed columns, so teams and times line up down the page.
    const teamRight = x + width - pointsWidth - px(56)
    let nameRight = teamRight
    if (hasTeams) {
      const pill = drawTeamPill(entry.team, teamRight, baseline)
      nameRight -= pill + px(8)
    }
    type(entry.relay ? "bold" : "normal", M.rowSize)
    doc.text(fit(entry.name, nameRight - nameX), nameX, baseline)
    if (entry.relay) {
      const half = (x + width - nameX) / 2
      type("normal", M.smallSize, INK_SECONDARY)
      legNames(entry).forEach((name, i) => {
        const legTop = top + M.rowHeight - px(2) + Math.floor(i / 2) * M.legHeight
        doc.text(fit(`${i + 1}  ${name}`, half - px(6)), nameX + (i % 2) * half, middle(legTop, M.legHeight, M.smallSize))
      })
    }
  }

  /** Blocks down two columns and across pages, under the header on the first. */
  function flow(blocks: Block[], top: number) {
    const width = (right - left - M.columnGap) / 2
    let column = 0
    let pageTop = top
    let y = top
    for (const block of blocks) {
      const gap = y === pageTop ? 0 : (block.gap ?? 0)
      if (y > pageTop && y + gap + block.height > bottom) {
        column++
        if (column === 2) {
          doc.addPage()
          column = 0
          pageTop = M.margin
        }
        y = pageTop
        if (block.continues) {
          drawEventTitle(block.continues, left + column * (width + M.columnGap), y, width, true)
          y += M.eventHeight + px(3)
        }
      } else {
        y += gap
      }
      block.draw(left + column * (width + M.columnGap), y, width)
      y += block.height
    }
  }

  function drawPageNumbers() {
    const pages = doc.getNumberOfPages()
    if (pages < 2) return
    for (let page = 1; page <= pages; page++) {
      doc.setPage(page)
      type("normal", FOOTER_SIZE, INK_TERTIARY)
      doc.text(`${page} / ${pages}`, right, pageHeight - M.margin / 2, { align: "right" })
    }
  }

  const events = swumEvents(state).map((event) => {
    const rows = eventLanes(state, event)
    return { event, rows, heats: heatCount(state, event, rows) }
  })

  /** An event's title with its first rows, then row by row, so a long list can cross columns. */
  function listBlocks(event: IntrasquadEventItem, rows: { mark: string; entry: EventEntry; time: string; points?: string }[]): Block[] {
    return rows.map((row, i) => {
      const lead = i === 0 ? M.eventHeight + px(3) : 0
      return {
        height: lead + rowHeight(row.entry),
        gap: i === 0 ? M.blockGap : 0,
        continues: i === 0 ? undefined : event,
        draw: (x, y, width) => {
          if (i === 0) drawEventTitle(event, x, y, width)
          drawRow(row, x, y + lead, width)
        },
      }
    })
  }

  /** An event as it's listed: a mixed one scored by gender is its women's event, then its men's. */
  function listedEvents(event: IntrasquadEventItem): { event: IntrasquadEventItem; lists: (entry: EventEntry) => boolean }[] {
    if (event.gender !== "X" || event.isRelay || !state.scoreByGender) return [{ event, lists: () => true }]
    return (["F", "M"] as const).map((gender) => ({ event: { ...event, gender }, lists: (entry) => entry.gender === gender }))
  }

  function psych() {
    const blocks = events.flatMap(({ event }) => {
      const entered = eventEntries(state, event)
      return listedEvents(event).flatMap(({ event: listed, lists }) => {
        const entries = entered.filter(lists)
        const ranks = seedRanks(entries)
        return listBlocks(
          listed,
          entries.map((entry) => ({ mark: String(ranks.get(entry.key)), entry, time: entryTime(entry) }))
        )
      })
    })
    flow(blocks, drawHeader(INTRASQUAD_PDFS.psych))
  }

  function breakBlock(minutes: number): Block {
    return {
      height: M.eventHeight,
      gap: M.blockGap,
      draw: (x, y, width) => {
        doc.setFillColor(...ACCENT_BG)
        doc.setDrawColor(...ACCENT_BORDER)
        doc.setLineWidth(0.75)
        doc.roundedRect(x, y, width, M.eventHeight, px(6), px(6), "FD")
        type("bold", M.rowSize, ACCENT)
        doc.text(`${minutes} Min Break`, x + width / 2, middle(y, M.eventHeight, M.rowSize), { align: "center" })
      },
    }
  }

  function heatSheet() {
    const { lanes } = state.settings
    const blocks = events.flatMap(({ event, rows, heats }, index) => [
      ...Array.from({ length: heats }, (_, i): Block => {
        const heat = i + 1
        const byLane = new Map(rows.filter((r) => r.heat === heat).map((r) => [r.lane, r]))
        const lead = heat === 1 ? M.eventHeight + px(3) : 0
        return {
          height: lead + M.heatHeight + lanes.reduce((sum, lane) => sum + rowHeight(byLane.get(lane)?.entry ?? null), 0),
          gap: heat === 1 ? M.blockGap : px(4),
          continues: heat === 1 ? undefined : event,
          draw: (x, y, width) => {
            if (heat === 1) drawEventTitle(event, x, y, width)
            let top = y + lead
            type("bold", M.heatSize, INK_TERTIARY)
            doc.text(`HEAT ${heat} OF ${heats}`, x, middle(top, M.heatHeight, M.heatSize), { charSpace: px(1) })
            top += M.heatHeight
            for (const lane of lanes) {
              const row = byLane.get(lane)
              rule(x, top, width)
              drawRow({ mark: String(lane), entry: row?.entry ?? null, time: row ? entryTime(row.entry) : "" }, x, top, width)
              top += rowHeight(row?.entry ?? null)
            }
          },
        }
      }),
      ...(event.breakMinutes && index < events.length - 1 ? [breakBlock(event.breakMinutes)] : []),
    ])
    flow(blocks, drawHeader(INTRASQUAD_PDFS.heats))
  }

  function results() {
    let top = drawHeader(INTRASQUAD_PDFS.results)
    const totals = postedTotals(state)
    const sections = [
      { label: "Combined", points: totals.combined },
      { label: "Women", points: totals.women },
      { label: "Men", points: totals.men },
    ].filter(({ points }) => points[0] > 0 || points[1] > 0)
    if (sections.length > 0) {
      const gap = px(10)
      const width = (right - left - gap * (sections.length - 1)) / sections.length
      const height = px(70)
      sections.forEach(({ label, points }, i) => {
        const x = left + i * (width + gap)
        doc.setDrawColor(...ACCENT_BORDER)
        doc.setLineWidth(0.75)
        doc.roundedRect(x, top, width, height, px(8), px(8), "S")
        type("bold", M.heatSize, ACCENT)
        doc.text(label.toUpperCase(), x + px(12), top + px(18), { charSpace: px(1) })
        const sides = ([1, 2] as const)
          .map((team) => ({ name: teamName(state, team)!, points: points[team - 1] }))
          .sort((a, b) => b.points - a.points)
        sides.forEach((side, r) => {
          const baseline = top + px(38) + r * px(19)
          type(r === 0 ? "bold" : "normal", M.eventSize)
          doc.text(fit(side.name, width - px(80)), x + px(12), baseline)
          doc.text(formatPoints(side.points), x + width - px(12), baseline, { align: "right" })
        })
      })
      top += height + M.headerGap
    }
    const blocks = events
      .filter(({ event }) => event.posted)
      .flatMap(({ event, rows }) => {
        const placed = eventResults(state, event, rows)
        const order = (r: LaneRow) => placed.get(r.entry.key)?.place ?? (r.status === "DQ" ? 1000 : 1001)
        const swum = rows.filter((r) => r.timeMs != null || r.status)
        return listedEvents(event).flatMap(({ event: listed, lists }) =>
          listBlocks(
            listed,
            swum
              .filter((r) => lists(r.entry))
              .sort((a, b) => order(a) - order(b) || a.entry.name.localeCompare(b.entry.name))
              .map((r) => {
                const result = placed.get(r.entry.key)
                return {
                  mark: result ? String(result.place) : "",
                  entry: r.entry,
                  time: r.timeMs != null ? formatTime(r.timeMs) : (r.status ?? ""),
                  points: result && result.points > 0 ? formatPoints(result.points) : "",
                }
              })
          )
        )
      })
    flow(blocks, top)
  }

  /** Boxes for a timer: one per split, one per watch. Returns nothing; labels sit inside, top left. */
  function drawWriteBoxes(labels: string[], x: number, top: number, width: number, height: number) {
    const gap = px(6)
    const boxWidth = (width - gap * (labels.length - 1)) / labels.length
    labels.forEach((label, i) => {
      const boxX = x + i * (boxWidth + gap)
      doc.setDrawColor(...WRITE_BORDER)
      doc.setLineWidth(0.75)
      doc.roundedRect(boxX, top, boxWidth, height, px(4), px(4), "S")
      type("normal", px(8), INK_TERTIARY)
      doc.text(label, boxX + px(5), top + px(11))
    })
  }
  const watchLabels = Array.from({ length: MAX_WATCHES }, (_, i) => `Watch ${i + 1}`)
  const splitLabels = (event: IntrasquadEventItem) =>
    state.settings.splits ? splitDistances(event.event, event.isRelay).map(String) : []
  const SPLITS_PER_LINE = 8
  const chunk = (labels: string[]) =>
    Array.from({ length: Math.ceil(labels.length / SPLITS_PER_LINE) }, (_, i) => labels.slice(i * SPLITS_PER_LINE, (i + 1) * SPLITS_PER_LINE))

  /** A packet per lane, every heat in order, empty lanes included so a timer never loses their place. */
  function timerSheets() {
    const nameWidth = px(250)
    const boxHeight = px(32)
    const splitHeight = px(26)
    for (const [i, lane] of state.settings.lanes.entries()) {
      if (i > 0) doc.addPage()
      let y = drawHeader(`Timer Sheet · Lane ${lane}`)
      for (const { event, rows, heats } of events) {
        for (let heat = 1; heat <= heats; heat++) {
          const row = rows.find((r) => r.heat === heat && r.lane === lane)
          const splits = row ? chunk(splitLabels(event)) : []
          const lead = heat === 1 ? M.eventHeight + px(6) : 0
          const body = row ? boxHeight + splits.length * (splitHeight + px(5)) : px(18)
          if (y + lead + body > bottom) {
            doc.addPage()
            type("bold", M.smallSize, ACCENT)
            doc.text(`LANE ${lane}`, left, M.margin + px(4), { charSpace: px(1) })
            y = M.margin + px(16)
            if (heat > 1) {
              drawEventTitle(event, left, y, right - left, true)
              y += M.eventHeight + px(6)
            }
          }
          if (heat === 1) drawEventTitle(event, left, y, right - left)
          y += lead
          type("bold", M.rowSize, INK_SECONDARY)
          const nameMiddle = row ? boxHeight : body
          doc.text(`Heat ${heat}`, left, middle(y, nameMiddle, M.rowSize))
          const nameX = left + px(56)
          if (row) {
            const legs = legNames(row.entry)
            // On the name's line: a relay's swimmers go under it.
            const pill = drawTeamPill(row.entry.team, nameX + nameWidth - px(12), middle(y, legs.length > 0 ? px(16) : boxHeight, M.rowSize))
            type("bold", M.eventSize)
            const nameY = legs.length > 0 ? middle(y, px(16), M.eventSize) : middle(y, boxHeight, M.eventSize)
            doc.text(fit(row.entry.name, nameWidth - px(8) - (pill > 0 ? pill + px(12) : 0)), nameX, nameY)
            if (legs.length > 0) {
              type("normal", px(8.5), INK_SECONDARY)
              doc.text(fit(legs.join(", "), nameWidth - px(8)), nameX, middle(y + px(16), px(14), px(8.5)))
            }
            drawWriteBoxes(watchLabels, nameX + nameWidth, y, right - nameX - nameWidth, boxHeight)
            splits.forEach((labels, i) =>
              drawWriteBoxes(labels, nameX, y + boxHeight + px(5) + i * (splitHeight + px(5)), right - nameX, splitHeight)
            )
          } else {
            type("normal", M.rowSize, INK_TERTIARY)
            doc.text("Empty", nameX, middle(y, body, M.rowSize))
          }
          y += body + px(8)
        }
        y += px(4)
      }
    }
  }

  if (kind === "psych") psych()
  else if (kind === "heats") heatSheet()
  else if (kind === "results") results()
  else timerSheets()
  drawPageNumbers()
  return doc
}
