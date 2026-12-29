import type { jsPDF } from "jspdf"
import {
  RECORD_MARK,
  recordMarkLabel,
  recordMarkNote,
  formatRecordTime,
  recordSwimmerLabel,
  TOP_TIMES_LIMIT,
  topTimesEventTitle,
  topTimesSpanLabel,
  topTimesTitle,
  type TeamAllTopTimesResponse,
  type TeamTopTime,
  type TeamTopTimesEvent,
} from "@swimbuzz/shared"
import {
  ACCENT,
  INK,
  INK_SECONDARY,
  INK_TERTIARY,
  M,
  NAME_MIN_TEXT_SCALE,
  RECORDS_LOGO_PATH,
  createCardPdf,
  drawCardBand,
  drawCardOutline,
  drawCardPdfFooters,
  drawCardPdfHeader,
  drawRowDivider,
  drawSeasonHighlight,
  flowCards,
  nameColumnSplit,
  px,
  swimmerNameLines,
} from "@/lib/records/records-card-pdf"

export type TopTimesPdfInput = {
  data: TeamAllTopTimesResponse
  /** The club logo (public/swimbuzz-logo.png) as PNG bytes, beside the header; null leaves it out. */
  logoPng?: Uint8Array | null
}

/** The club logo's public path; the browser fetches it, the server reads it from apps/web/public. */
export const TOP_TIMES_LOGO_PATH = RECORDS_LOGO_PATH

/**
 * The swimmer column's share of the room it splits with the Meet column when both fit with room to
 * spare (the extra goes to the meet); when they don't, they split it in proportion to their widths.
 */
const NAME_SHARE = 0.48
/** A relay's swimmer column, for all four names on one line. */
const RELAY_NAME_SHARE = 0.65

const COLUMN = {
  rankWidth: px(20),
  yearWidth: px(32),
  timeWidth: px(50),
}

/**
 * Every record event's top 10 for one gender on Letter pages, laid out like the records page's
 * Top 10 view: each event's list as a card, in records-table order (rank, swimmer(s), meet, year,
 * time; this season's swims in bold gold on a gold highlight), two cards to a row and rows sized so
 * four rows of full top 10s fit on a page; a card with fewer than ten swims keeps a full card's room.
 * Relays get one full-width card a row, their four swimmers on one line beside the meet, flowing on
 * right after the individual events. A row only holds one kind (individual or relay), and never
 * splits across pages.
 */
export function buildTopTimesPdf({ data, logoPng = null }: TopTimesPdfInput): jsPDF {
  const title = topTimesTitle(data.gender, data.mode)
  // "Nov 1, 2017 – Nov 23, 2026": from the earliest imported meet to the latest imported swim.
  const details = topTimesSpanLabel(data.since, data.lastSwimDate)
  const pdf = createCardPdf(title)
  const { doc, setType, textFitted, textWidths, baselineIn } = pdf
  const y = drawCardPdfHeader(pdf, { title, details, logoPng })

  const nameLines = (event: TeamTopTimesEvent, time: TeamTopTime): string[] =>
    swimmerNameLines(
      event.relay,
      time.swimmers.map((s) => recordSwimmerLabel(time, s))
    )
  const rowHeight = (event: TeamTopTimesEvent, time: TeamTopTime) =>
    nameLines(event, time).length * M.lineHeight + M.rowPadY * 2
  /** A full row: one line, a relay's swimmers included. */
  const fullRowHeight = () => M.lineHeight + M.rowPadY * 2
  /**
   * A card's height, with blank room for the rest of a top 10 when it has fewer than ten swims ("No
   * swims yet." takes the first row's place).
   */
  const blockHeight = (event: TeamTopTimesEvent) =>
    M.bandHeight +
    (event.times.length > 0
      ? event.times.reduce((sum, time) => sum + rowHeight(event, time), 0)
      : M.lineHeight + M.rowPadY * 2) +
    Math.max(0, TOP_TIMES_LIMIT - Math.max(1, event.times.length)) * fullRowHeight()

  /** The swimmer column's width in every card of one kind, sized from every swimmer and meet of that kind. */
  const nameColumnWidths = new Map<boolean, number>()
  function nameColumnWidth(relay: boolean, blockWidth: number): number {
    const known = nameColumnWidths.get(relay)
    if (known !== undefined) return known
    // The room between the rank and the year, as drawBlock lays a card out.
    const span = blockWidth - COLUMN.rankWidth - M.cellPadX * 2 - COLUMN.timeWidth - COLUMN.yearWidth
    const events = data.events.filter((event) => event.relay === relay)
    const width = nameColumnSplit({
      nameWidths: textWidths(
        events.flatMap((event) =>
          event.times.flatMap((time) => nameLines(event, time).map((text) => ({ text, bold: time.isThisSeason })))
        )
      ),
      meetWidths: textWidths(
        events.flatMap((event) =>
          event.times.flatMap((time) => (time.meetName ? [{ text: time.meetName, bold: false }] : []))
        )
      ),
      room: span - M.cellPadX,
      share: relay ? RELAY_NAME_SHARE : NAME_SHARE,
      span,
    })
    nameColumnWidths.set(relay, width)
    return width
  }

  function drawBlock(event: TeamTopTimesEvent, x: number, top: number, blockWidth: number) {
    const height = blockHeight(event)
    let rowTop = drawCardBand(pdf, topTimesEventTitle(event), x, top, blockWidth)

    if (event.times.length === 0) {
      setType("normal", M.textSize, INK_TERTIARY)
      doc.text("No swims yet.", x + M.cellPadX, baselineIn(rowTop, M.lineHeight + M.rowPadY * 2, M.textSize))
    }

    const rankRight = x + COLUMN.rankWidth
    const nameX = rankRight + M.cellPadX
    const timeRight = x + blockWidth - M.cellPadX
    const yearRight = timeRight - COLUMN.timeWidth
    // One split for every card of this kind, so the columns line up from card to card.
    const nameWidth = nameColumnWidth(event.relay, blockWidth)
    const meetX = nameX + nameWidth + M.cellPadX
    const meetWidth = yearRight - COLUMN.yearWidth - meetX
    event.times.forEach((time, index) => {
      const height = rowHeight(event, time)
      if (index > 0) drawRowDivider(pdf, x, rowTop, blockWidth)
      if (time.isThisSeason) drawSeasonHighlight(pdf, x, rowTop, blockWidth, height)
      const tied = event.times[index - 1]?.rank === time.rank || event.times[index + 1]?.rank === time.rank
      const firstLine = baselineIn(rowTop + M.rowPadY, M.lineHeight, M.textSize)
      const season = time.isThisSeason
      setType("bold", M.textSize, INK_TERTIARY)
      const rankText = tied ? `T${time.rank}` : String(time.rank)
      doc.text(rankText, rankRight, firstLine, { align: "right" })
      if (recordMarkLabel(time)) {
        // The gold "*" hangs off the rank's left edge ("*3"), like on the page.
        doc.setTextColor(...ACCENT)
        doc.text(RECORD_MARK, rankRight - doc.getTextWidth(rankText) - px(1), firstLine, { align: "right" })
      }
      setType(season ? "bold" : "normal", M.textSize, season ? ACCENT : INK)
      const lines = nameLines(event, time)
      lines.forEach((name, i) =>
        textFitted(name, nameX, firstLine + i * M.lineHeight, nameWidth, NAME_MIN_TEXT_SCALE)
      )
      if (time.meetName) {
        setType("normal", M.textSize, season ? ACCENT : INK_SECONDARY)
        textFitted(time.meetName, meetX, firstLine, meetWidth)
      }
      setType(season ? "bold" : "normal", M.textSize, season ? ACCENT : INK_SECONDARY)
      doc.text(String(time.year), yearRight, firstLine, { align: "right" })
      setType("bold", M.textSize, season ? ACCENT : INK)
      doc.text(formatRecordTime(time.timeMs), timeRight, firstLine, { align: "right" })
      rowTop += height
    })

    drawCardOutline(pdf, x, top, blockWidth, height)
  }

  // Rows of cards flow down the page; the relays carry on right after the individual events.
  flowCards(pdf, y, data.events, blockHeight, (event, x, top, width) => drawBlock(event, x, top, width))

  drawCardPdfFooters(pdf, {
    label: `${title} · ${details}`,
    note: recordMarkNote(data.events.flatMap((event) => event.times)),
  })
  return doc
}
