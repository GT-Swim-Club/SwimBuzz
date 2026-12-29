import type { jsPDF } from "jspdf"
import {
  RECORD_MARK,
  recordMarkLabel,
  recordMarkNote,
  RECORD_HISTORY_CURRENT,
  formatRecordTime,
  recordDateLabel,
  recordHistoryTitle,
  recordsAsOfLabel,
  recordSwimmerLabel,
  topTimesEventTitle,
  type TeamAllRecordHistoryResponse,
  type TeamRecordHistoryEvent,
  type TeamRecordItem,
} from "@swimbuzz/shared"
import {
  ACCENT,
  INK,
  INK_SECONDARY,
  INK_TERTIARY,
  M,
  NAME_MIN_TEXT_SCALE,
  PRIMARY,
  WHITE,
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

export type RecordHistoryPdfInput = {
  data: TeamAllRecordHistoryResponse
  /** The club logo (public/swimbuzz-logo.png) as PNG bytes, beside the header; null leaves it out. */
  logoPng?: Uint8Array | null
}

/** The swimmer column's share of the room it splits with the Meet column, as on the Top 10 PDF. */
const NAME_SHARE = 0.48
const RELAY_NAME_SHARE = 0.65
/**
 * The most of that room names take when names and meets don't both fit: a holder's name (and the
 * "Current" pill) matters more than the meet, which is cut first.
 */
const NAME_MAX_SHARE = 0.62

/** The time, with a manual or unofficial record's gold "*" before it. */
const TIME_WIDTH = px(50)

/** The gold "Current" pill after the current record's swimmer(s). */
const PILL = {
  size: px(8.5),
  height: px(11),
  padX: px(4),
  gap: px(5),
}

/**
 * Every record event's history for one gender on Letter pages, laid out like the records page's
 * History view: each event's records as a card, newest first (swimmer(s), meet, date, time; the
 * current record marked "Current"; this season's in bold gold on a gold highlight), in records-table
 * order, two cards to a row (paired cards as tall as the taller) and relays one full-width card a row.
 * A row only holds one kind (individual or relay), and never splits across pages.
 */
export function buildRecordHistoryPdf({ data, logoPng = null }: RecordHistoryPdfInput): jsPDF {
  const title = recordHistoryTitle(data.gender)
  // "Rev. Nov 23, 2026": the latest imported swim's day, like the records sheet.
  const details = recordsAsOfLabel(data.lastSwimDate)
  const pdf = createCardPdf(title)
  const { doc, setType, textFitted, textWidths, baselineIn } = pdf
  const y = drawCardPdfHeader(pdf, { title, details, logoPng })

  setType("bold", PILL.size)
  const pillWidth = doc.getTextWidth(RECORD_HISTORY_CURRENT) + PILL.padX * 2
  /** Room the "Current" pill takes after the current record's first name line. */
  const pillReserve = pillWidth + PILL.gap

  const nameLines = (event: TeamRecordHistoryEvent, record: TeamRecordItem): string[] =>
    swimmerNameLines(
      event.relay,
      record.swimmers.map((s) => recordSwimmerLabel(record, s))
    )
  const rowHeight = (event: TeamRecordHistoryEvent, record: TeamRecordItem) =>
    nameLines(event, record).length * M.lineHeight + M.rowPadY * 2
  /** A card's height: its band and every record ("No record yet." takes one row). */
  const blockHeight = (event: TeamRecordHistoryEvent) =>
    M.bandHeight +
    (event.records.length > 0
      ? event.records.reduce((sum, record) => sum + rowHeight(event, record), 0)
      : M.lineHeight + M.rowPadY * 2)

  // The date column fits the widest date ("Mar 28, 2025"), with a gap before it.
  const dateWidth =
    Math.max(
      0,
      ...textWidths(
        data.events.flatMap((event) => event.records.map((record) => ({ text: recordDateLabel(record), bold: record.isThisSeason })))
      )
    ) + M.cellPadX

  /** The swimmer column's width in every card of one kind, so the columns line up from card to card. */
  const nameColumnWidths = new Map<boolean, number>()
  function nameColumnWidth(relay: boolean, blockWidth: number): number {
    const known = nameColumnWidths.get(relay)
    if (known !== undefined) return known
    // The room left of the date, as drawBlock lays a card out.
    const span = blockWidth - M.cellPadX * 2 - TIME_WIDTH - dateWidth
    const events = data.events.filter((event) => event.relay === relay)
    const nameTexts = events.flatMap((event) =>
      event.records.flatMap((record, index) =>
        nameLines(event, record).map((text, line) => ({
          text,
          bold: record.isThisSeason,
          // The current record's first line has the pill after it.
          extra: index === 0 && line === 0 ? pillReserve : 0,
        }))
      )
    )
    const nameWidths = textWidths(nameTexts).map((width, i) => width + nameTexts[i]!.extra)
    const meetWidths = textWidths(
      events.flatMap((event) =>
        event.records.flatMap((record) => (record.meetName ? [{ text: record.meetName, bold: false }] : []))
      )
    )
    const room = span - M.cellPadX
    const share = relay ? RELAY_NAME_SHARE : NAME_SHARE
    const nameNeed = Math.max(0, ...nameWidths)
    const meetNeed = Math.max(0, ...meetWidths)
    // Both fit: the same split as the Top 10. Otherwise names get what they need (up to a cap) and
    // meets are cut.
    const width =
      meetNeed === 0 || nameNeed + meetNeed <= room
        ? nameColumnSplit({ nameWidths, meetWidths, room, share, span })
        : Math.min(Math.max(nameNeed, room * share), room * Math.max(share, NAME_MAX_SHARE))
    nameColumnWidths.set(relay, width)
    return width
  }

  function drawPill(x: number, baseline: number) {
    const top = baseline - M.textSize * 0.35 - PILL.height / 2 - px(0.5)
    doc.setFillColor(...PRIMARY)
    doc.roundedRect(x, top, pillWidth, PILL.height, PILL.height / 2, PILL.height / 2, "F")
    setType("bold", PILL.size, WHITE)
    doc.text(RECORD_HISTORY_CURRENT, x + pillWidth / 2, baselineIn(top, PILL.height, PILL.size), { align: "center" })
  }

  function drawBlock(event: TeamRecordHistoryEvent, x: number, top: number, blockWidth: number, height: number) {
    let rowTop = drawCardBand(pdf, topTimesEventTitle(event), x, top, blockWidth)

    if (event.records.length === 0) {
      setType("normal", M.textSize, INK_TERTIARY)
      doc.text("No record yet.", x + M.cellPadX, baselineIn(rowTop, M.lineHeight + M.rowPadY * 2, M.textSize))
    }

    const nameX = x + M.cellPadX
    const timeRight = x + blockWidth - M.cellPadX
    const dateRight = timeRight - TIME_WIDTH
    const nameWidth = nameColumnWidth(event.relay, blockWidth)
    const meetX = nameX + nameWidth + M.cellPadX
    const meetWidth = dateRight - dateWidth - meetX
    event.records.forEach((record, index) => {
      const rowH = rowHeight(event, record)
      if (index > 0) drawRowDivider(pdf, x, rowTop, blockWidth)
      if (record.isThisSeason) drawSeasonHighlight(pdf, x, rowTop, blockWidth, rowH)
      const firstLine = baselineIn(rowTop + M.rowPadY, M.lineHeight, M.textSize)
      const season = record.isThisSeason
      const current = index === 0
      nameLines(event, record).forEach((name, i) => {
        setType(season ? "bold" : "normal", M.textSize, season ? ACCENT : INK)
        const pill = current && i === 0
        const drawn = textFitted(
          name,
          nameX,
          firstLine + i * M.lineHeight,
          nameWidth - (pill ? pillReserve : 0),
          NAME_MIN_TEXT_SCALE
        )
        if (pill) drawPill(nameX + drawn + PILL.gap, firstLine)
      })
      if (record.meetName) {
        setType("normal", M.textSize, season ? ACCENT : INK_SECONDARY)
        textFitted(record.meetName, meetX, firstLine, meetWidth)
      }
      setType(season ? "bold" : "normal", M.textSize, season ? ACCENT : INK_SECONDARY)
      doc.text(recordDateLabel(record), dateRight, firstLine, { align: "right" })
      setType("bold", M.textSize, season ? ACCENT : INK)
      const time = formatRecordTime(record.timeMs)
      doc.text(time, timeRight, firstLine, { align: "right" })
      if (recordMarkLabel(record)) {
        // The gold "*" before a manually added or unofficial time ("*22.48"), like on the page.
        doc.setTextColor(...ACCENT)
        doc.text(RECORD_MARK, timeRight - doc.getTextWidth(time), firstLine, { align: "right" })
      }
      rowTop += rowH
    })

    drawCardOutline(pdf, x, top, blockWidth, height)
  }

  // Rows of cards flow down the page, a row's cards as tall as its tallest; relays carry on after.
  flowCards(pdf, y, data.events, blockHeight, drawBlock)

  drawCardPdfFooters(pdf, {
    label: `${title} · ${details}`,
    note: recordMarkNote(data.events.flatMap((event) => event.records)),
  })
  return doc
}
