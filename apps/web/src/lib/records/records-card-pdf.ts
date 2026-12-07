import { jsPDF } from "jspdf"
import { MANUAL_RECORD_MARK, MANUAL_RECORD_NOTE, MEET_HEADER, RECORDS_EXPORT } from "@swimbuzz/shared"
import { HELVETICA_CAP_HEIGHT } from "@/lib/meet/meet-pdf-details"
import { pdfText } from "@/lib/meet/roster-summary-pdf"

/**
 * Shared pieces of the records page's card PDFs (Top 10, Record History): Letter pages with the club
 * logo, eyebrow, title and a details line on top, event cards flowing two to a row (relays one a
 * row), and a footer with the title, "*Unverified" and page numbers.
 */

/** The club logo's public path; the browser fetches it, the server reads it from apps/web/public. */
export const RECORDS_LOGO_PATH = "/swimbuzz-logo.png"

export type RGB = [number, number, number]

// Light-theme brand tokens (variables.css); the PDF is always printed on white.
export const ACCENT: RGB = [140, 107, 56]
/** --brand-color-primary, for the "Current" pill's fill. */
export const PRIMARY: RGB = [181, 141, 79]
export const WHITE: RGB = [255, 255, 255]
export const INK: RGB = [31, 31, 31]
export const INK_SECONDARY: RGB = [89, 89, 89]
export const INK_TERTIARY: RGB = [140, 140, 140]
export const BORDER: RGB = [234, 234, 234]
/** An event's heading band: --brand-color-fill-secondary at 60% on white, like the page's cards. */
export const HEADER_BG: RGB = [246, 246, 246]
/** This season's rows: the accent gold at 12% on white, behind their bold gold text. */
export const SEASON_BG: RGB = [241, 237, 231]

/** CSS px → PDF pt at 96dpi. */
export const px = (n: number) => n * 0.75

const TITLE_SIZE = px(26)

/** Individual events' cards side by side in each row, wide enough for each swim's meet. */
export const CARD_COLUMNS = 2
/** Relays, with all four swimmers on a line beside the meet, get the page's width: one card a row. */
export const RELAY_CARD_COLUMNS = 1
/** Relay swimmers per line: all four ("Sara Ukic, Rachel Fulton, Caroline Porterfield, Sabina Mrzyglod"). */
export const RELAY_NAMES_PER_LINE = 4
/** A meet name too wide for its column shrinks to this much of the text size before it's cut. */
export const MIN_TEXT_SCALE = 0.85
/**
 * A swimmer name shrinks further, so a long name with a leadoff's "(R)" ("Sarnai Chimidkhorloo (R)")
 * still fits whole rather than losing letters.
 */
export const NAME_MIN_TEXT_SCALE = 0.75
/** The logo's corner radius as a share of its size, like the nav's rounded-md 32px logo. */
const LOGO_RADIUS = 6 / 32

export const M = {
  margin: px(40),
  titleSize: TITLE_SIZE,
  eyebrowSize: TITLE_SIZE * MEET_HEADER.eyebrowSize,
  eyebrowCharSpace: px(1.5),
  detailsSize: px(14),
  titleGapAbove: TITLE_SIZE * MEET_HEADER.gapAboveTitle,
  titleGapBelow: TITLE_SIZE * MEET_HEADER.gapBelowTitle,
  logoGap: TITLE_SIZE * MEET_HEADER.iconGap,
  logoOvershoot: TITLE_SIZE * MEET_HEADER.iconOvershoot,
  headerGap: px(18),
  columnGap: px(12),
  blockGap: px(10),
  bandHeight: px(22),
  bandSize: px(12.5),
  textSize: px(11),
  lineHeight: px(13),
  rowPadY: px(2.5),
  cellPadX: px(6),
  radius: px(6),
  footerSize: px(10),
  /** This season's row highlight, inset inside the card so it clears the rounded corners. */
  seasonInsetX: px(3),
  seasonInsetY: px(1.5),
  seasonRadius: px(4),
}

/** A relay row's swimmer lines: all four on one line, and a relay with no names known is one "–". */
export function swimmerNameLines(relay: boolean, names: string[]): string[] {
  if (names.length === 0 || names.every((name) => name === "–")) return ["–"]
  if (!relay) return names
  const lines: string[] = []
  for (let i = 0; i < names.length; i += RELAY_NAMES_PER_LINE) {
    lines.push(names.slice(i, i + RELAY_NAMES_PER_LINE).join(", "))
  }
  return lines
}

/** A Letter page and the text helpers every card PDF draws with. */
export function createCardPdf(title: string) {
  const doc = new jsPDF({ unit: "pt", format: "letter", orientation: "portrait" })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const left = M.margin
  const right = pageWidth - M.margin
  doc.setProperties({ title: `${title} - ${RECORDS_EXPORT.eyebrow}`, author: "SwimBuzz", creator: "SwimBuzz" })

  function setType(style: "normal" | "bold", size: number, color: RGB = INK) {
    doc.setFont("helvetica", style)
    doc.setFontSize(size)
    doc.setTextColor(...color)
  }

  /**
   * Text cut to `maxWidth` with an ellipsis, in the current font. A trailing marker like a relay
   * leadoff's " (R)" is kept and the name before it cut instead, so a cut never reads as the whole
   * name followed by "…".
   */
  function fit(raw: string, maxWidth: number): string {
    const text = pdfText(raw)
    if (doc.getTextWidth(text) <= maxWidth) return text
    const marker = /\s\([A-Z]{1,3}\)$/.exec(text)?.[0] ?? ""
    let cut = text.slice(0, text.length - marker.length)
    while (cut.length > 0 && doc.getTextWidth(`${cut}…${marker}`) > maxWidth) cut = cut.slice(0, -1)
    return `${cut.trimEnd()}…${marker}`
  }

  /**
   * Text at (x, y) in the current font, shrunk (down to `minScale`) to fit `maxWidth` before it's
   * cut with an ellipsis, so long swimmer and meet names rarely lose letters. Returns the drawn width.
   */
  function textFitted(raw: string, x: number, y: number, maxWidth: number, minScale = MIN_TEXT_SCALE): number {
    const size = doc.getFontSize()
    const width = doc.getTextWidth(pdfText(raw))
    if (width > maxWidth) doc.setFontSize(Math.max(size * minScale, (size * maxWidth) / width))
    const text = fit(raw, maxWidth)
    doc.text(text, x, y)
    const drawn = doc.getTextWidth(text)
    doc.setFontSize(size)
    return drawn
  }

  /** Each text's width at the card text size, bold or not. */
  function textWidths(texts: Array<{ text: string; bold: boolean }>): number[] {
    return texts.map(({ text, bold }) => {
      setType(bold ? "bold" : "normal", M.textSize)
      return doc.getTextWidth(pdfText(text))
    })
  }

  const baselineIn = (top: number, height: number, size: number) => top + height / 2 + size * 0.35

  return {
    doc,
    left,
    right,
    contentBottom: pageHeight - M.margin,
    footerBaseline: pageHeight - px(20),
    setType,
    fit,
    textFitted,
    textWidths,
    baselineIn,
  }
}

export type CardPdf = ReturnType<typeof createCardPdf>

/**
 * The first page's header: the club logo beside the eyebrow, title and details line, as tall as all
 * three and reaching a little past both ends, like a meet PDF's icon; its corners rounded like the
 * nav's logo. Returns where the cards start.
 */
export function drawCardPdfHeader(
  pdf: CardPdf,
  { title, details, logoPng }: { title: string; details: string; logoPng: Uint8Array | null }
): number {
  const { doc, left, right, setType, fit } = pdf
  let textX = left
  if (logoPng) {
    const logoSize =
      M.eyebrowSize * HELVETICA_CAP_HEIGHT +
      M.titleGapAbove +
      M.titleSize * HELVETICA_CAP_HEIGHT +
      M.titleGapBelow +
      M.detailsSize * HELVETICA_CAP_HEIGHT +
      M.logoOvershoot * 2
    const logoTop = M.margin - M.logoOvershoot
    const radius = logoSize * LOGO_RADIUS
    try {
      doc.saveGraphicsState()
      doc.roundedRect(left, logoTop, logoSize, logoSize, radius, radius, null)
      doc.clip()
      doc.discardPath()
      doc.addImage(logoPng, "PNG", left, logoTop, logoSize, logoSize)
      textX = left + logoSize + M.logoGap
    } catch {
      // Unreadable image: leave the logo out.
    } finally {
      doc.restoreGraphicsState()
    }
  }

  setType("bold", M.eyebrowSize, ACCENT)
  let baseline = M.margin + M.eyebrowSize * HELVETICA_CAP_HEIGHT
  doc.text(RECORDS_EXPORT.eyebrow.toUpperCase(), textX, baseline, { charSpace: M.eyebrowCharSpace })
  setType("bold", M.titleSize)
  baseline += M.titleGapAbove + M.titleSize * HELVETICA_CAP_HEIGHT
  doc.text(fit(title, right - textX), textX, baseline)
  setType("normal", M.detailsSize, INK_SECONDARY)
  baseline += M.titleGapBelow + M.detailsSize * HELVETICA_CAP_HEIGHT
  doc.text(fit(details, right - textX), textX, baseline)
  // The logo reaches past the details' baseline: keep the cards clear of it.
  if (logoPng) baseline += M.logoOvershoot
  return baseline + M.headerGap
}

/** A card's heading band and the line under it; returns where its rows start. */
export function drawCardBand(pdf: CardPdf, title: string, x: number, top: number, width: number): number {
  const { doc, setType, fit, baselineIn } = pdf
  doc.setFillColor(...HEADER_BG)
  doc.roundedRect(x, top, width, M.bandHeight, M.radius, M.radius, "F")
  doc.rect(x, top + M.bandHeight - M.radius, width, M.radius, "F")
  setType("bold", M.bandSize)
  doc.text(fit(title, width - M.cellPadX * 2), x + M.cellPadX, baselineIn(top, M.bandHeight, M.bandSize))
  const rowTop = top + M.bandHeight
  doc.setLineWidth(0.75)
  doc.setDrawColor(...BORDER)
  doc.line(x, rowTop, x + width, rowTop)
  return rowTop
}

/** The line between two rows of a card. */
export function drawRowDivider(pdf: CardPdf, x: number, top: number, width: number) {
  pdf.doc.setLineWidth(0.5)
  pdf.doc.setDrawColor(...BORDER)
  pdf.doc.line(x + M.cellPadX, top, x + width - M.cellPadX, top)
}

/** This season's row: a gold highlight inset inside the card. */
export function drawSeasonHighlight(pdf: CardPdf, x: number, top: number, width: number, height: number) {
  pdf.doc.setFillColor(...SEASON_BG)
  pdf.doc.roundedRect(
    x + M.seasonInsetX,
    top + M.seasonInsetY,
    width - M.seasonInsetX * 2,
    height - M.seasonInsetY * 2,
    M.seasonRadius,
    M.seasonRadius,
    "F"
  )
}

/** A card's rounded outline, drawn last over its band and rows. */
export function drawCardOutline(pdf: CardPdf, x: number, top: number, width: number, height: number) {
  pdf.doc.setLineWidth(0.75)
  pdf.doc.setDrawColor(...BORDER)
  pdf.doc.roundedRect(x, top, width, height, M.radius, M.radius, "S")
}

/**
 * Cards in rows of consecutive events of one kind (an individual event never shares a row with a
 * relay), flowing down the page; a row moves to a new page when it doesn't fit (never the page's
 * first). `draw` gets each card's spot and its row's height, so cards in a row can match.
 */
export function flowCards<T extends { relay: boolean }>(
  pdf: CardPdf,
  startY: number,
  events: T[],
  heightOf: (event: T) => number,
  draw: (event: T, x: number, top: number, width: number, rowHeight: number) => void
) {
  const columnsFor = (event: T) => (event.relay ? RELAY_CARD_COLUMNS : CARD_COLUMNS)
  const rows: T[][] = []
  for (const event of events) {
    const last = rows[rows.length - 1]
    if (last && last.length < columnsFor(last[0]!) && last[0]!.relay === event.relay) last.push(event)
    else rows.push([event])
  }
  let y = startY
  for (const row of rows) {
    const height = Math.max(...row.map(heightOf))
    if (y > M.margin && y + height > pdf.contentBottom) {
      pdf.doc.addPage()
      y = M.margin
    }
    const columns = columnsFor(row[0]!)
    const width = (pdf.right - pdf.left - M.columnGap * (columns - 1)) / columns
    row.forEach((event, column) => draw(event, pdf.left + column * (width + M.columnGap), y, width, height))
    y += height + M.blockGap
  }
}

/** Footer: `label` on the left; "*Unverified" (when any time carries the gold "*") and the page number on the right. */
export function drawCardPdfFooters(pdf: CardPdf, { label, anyManual }: { label: string; anyManual: boolean }) {
  const { doc, left, right, footerBaseline, setType, fit } = pdf
  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page)
    setType("normal", M.footerSize, INK_TERTIARY)
    const pageLabel = `${page} / ${pages}`
    doc.text(pageLabel, right, footerBaseline, { align: "right" })
    let rightEdge = right - doc.getTextWidth(pageLabel)
    if (anyManual) {
      rightEdge -= px(16)
      doc.text(MANUAL_RECORD_NOTE, rightEdge, footerBaseline, { align: "right" })
      rightEdge -= doc.getTextWidth(MANUAL_RECORD_NOTE)
      doc.setTextColor(...ACCENT)
      doc.text(MANUAL_RECORD_MARK, rightEdge, footerBaseline, { align: "right" })
      rightEdge -= doc.getTextWidth(MANUAL_RECORD_MARK)
      doc.setTextColor(...INK_TERTIARY)
    }
    doc.text(fit(label, rightEdge - left - px(16)), left, footerBaseline)
  }
}

/**
 * The swimmer column's width in every card of one kind (individual or relay), so each column starts
 * and ends in the same place on every card. `room` is what the swimmer and meet columns share (less
 * the gap between them). Names get what they need when both fit (the meet takes the rest), and
 * otherwise the split that cuts the fewest entries (then shrinks them least), so one long meet name
 * doesn't squeeze every swimmer.
 */
export function nameColumnSplit({
  nameWidths,
  meetWidths,
  room,
  share,
  span,
}: {
  nameWidths: number[]
  meetWidths: number[]
  room: number
  /** The name column's share of `room` when both fit with room to spare. */
  share: number
  /** The whole width, gap included, that names get when no row has a meet. */
  span: number
}): number {
  const nameNeed = Math.max(0, ...nameWidths)
  const meetNeed = Math.max(0, ...meetWidths)
  if (meetNeed === 0) return span
  if (nameNeed + meetNeed <= room) return Math.min(Math.max(nameNeed, room * share), room - meetNeed)
  /** [entries cut, total shrink] for a name column `w` wide: lower is better. */
  const cost = (w: number): [number, number] => {
    let cuts = 0
    let shrink = 0
    const tally = (list: number[], column: number, minScale: number) => {
      for (const textWidth of list) {
        if (textWidth * minScale > column) cuts++
        shrink += Math.max(0, textWidth - column)
      }
    }
    tally(nameWidths, w, NAME_MIN_TEXT_SCALE)
    tally(meetWidths, room - w, MIN_TEXT_SCALE)
    return [cuts, shrink]
  }
  // Only the widths where some entry starts or stops fitting (at full or shrunk size) matter.
  const candidates = [
    room * share,
    ...nameWidths.flatMap((textWidth) => [textWidth, textWidth * NAME_MIN_TEXT_SCALE]),
    ...meetWidths.flatMap((textWidth) => [room - textWidth, room - textWidth * MIN_TEXT_SCALE]),
  ].filter((w) => w > 0 && w < room)
  return candidates.reduce((best, w) => {
    const [cuts, shrink] = cost(w)
    const [bestCuts, bestShrink] = cost(best)
    return cuts < bestCuts || (cuts === bestCuts && shrink < bestShrink) ? w : best
  }, room * share)
}
