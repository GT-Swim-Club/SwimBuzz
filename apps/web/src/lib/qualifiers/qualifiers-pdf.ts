import { jsPDF } from "jspdf"
import { MEET_HEADER } from "@swimbuzz/shared"
import { HELVETICA_CAP_HEIGHT } from "@/lib/meet/meet-pdf-details"
import { MEDIUM_CHAR_SPACE, MEDIUM_STROKE, pdfText } from "@/lib/meet/roster-summary-pdf"
import { drawEventOrderTimesPdf } from "@/lib/meet/event-order-pdf"
import type { EventOrderWithHeats } from "@/lib/meet/event-heats"
import type { PlaceTimes } from "@/lib/meet/place-times"

const EYEBROW = "Georgia Tech Swim Club"

export type QualifiersPdfRow = {
  lead: string
  /** The event's number at Nationals, as a gold badge before the lead (an athlete's events). */
  eventNumber?: number | null
  time: string
  margin: string
  /** "12th": where the time would have placed in last year's Nationals prelims ("" for a relay). */
  place?: string | null
  meet: string
  date: string
  /** A relay over its cut: the margin ("+0.45") in grey instead of the under-the-cut green. */
  marginOver?: boolean
  /** Cut short to fit the lead column instead of widening it (a relay's swimmers, by event). */
  squeezeLead?: boolean
  /** A second, grey line under the row from the lead on: a relay's four swimmers. */
  subline?: string | null
}

/** An event (its swimmers, fastest first) or an athlete (their events): a group of rows. */
export type QualifiersPdfSection = {
  title: string
  /** The event's number at Nationals, as a gold badge before the title (an event's group). */
  eventNumber?: number | null
  /** An event's cut ("25.99"), in grey after its name; athletes have none. */
  meta?: string
  rows: QualifiersPdfRow[]
}

export type QualifiersPdfInput = {
  /** "2027 Nationals Events & Qualifiers" */
  title: string
  /** "Women · 12 qualifiers · 19 cuts" */
  details: string
  sections: QualifiersPdfSection[]
  /** Shown instead of the sections when there are none. */
  emptyMessage: string
  /** The Nationals meet's order of events, drawn under the header before the qualifiers. */
  eventOrder?: EventOrderWithHeats | null
  /** Last season's Nationals champion and 24th place times beside each event, by side (its 8th and 16th go unused). */
  placeTimes?: ((gender: "F" | "M", event: string) => PlaceTimes | null) | null
  /** This season's Nationals cut beside each event, by side. */
  cutTime?: ((gender: "F" | "M", event: string) => string | null) | null
  /** Where those times are from ("2026 Nationals"): the footnote, with a "*", to their heads' "*". */
  placeTimesNote?: string | null
  /** The place column's label ("’26 Rank"), with the others atop each page's table. */
  rankLabel?: string | null
  /** Where the places are from ("2026 Nationals Prelims"): the qualifier pages' footnote to a "*" on the rank label. */
  rankNote?: string | null
  /** The Nationals meet's icon as a square PNG (logo fitted whole), beside the header; null for none. */
  iconPng?: Uint8Array | null
  /** The first column's label, naming the groups: "Athlete" or "Event". */
  groupLabel: string
  /** The second column's label, naming the rows: "Event" or "Athlete". */
  leadLabel: string
}

type RGB = [number, number, number]

// Light-theme brand tokens (variables.css); the PDF is always printed on white.
const ACCENT: RGB = [140, 107, 56]
const ACCENT_BORDER: RGB = [203, 188, 165]
const ACCENT_BG: RGB = [244, 240, 235]
const INK: RGB = [31, 31, 31]
const INK_SECONDARY: RGB = [89, 89, 89]
const INK_TERTIARY: RGB = [140, 140, 140]
const BORDER: RGB = [234, 234, 234]
/** --brand-color-primary-border: the rule between groups, a step up from the rows' BORDER. */
const GROUP_RULE: RGB = [217, 213, 202]
/** --brand-color-success-text: the margin under the cut, green like the page. */
const SUCCESS: RGB = [21, 128, 61]

/** CSS px → PDF pt at 96dpi. */
const px = (n: number) => n * 0.75

const TITLE_SIZE = px(26)

const M = {
  margin: px(40),
  titleSize: TITLE_SIZE,
  eyebrowSize: TITLE_SIZE * MEET_HEADER.eyebrowSize,
  eyebrowCharSpace: px(1.5),
  // A size up from the meet header's details line: here it's the only line under the title.
  detailsSize: px(15),
  titleGapAbove: TITLE_SIZE * MEET_HEADER.gapAboveTitle,
  titleGapBelow: TITLE_SIZE * MEET_HEADER.gapBelowTitle,
  iconGap: TITLE_SIZE * MEET_HEADER.iconGap,
  iconOvershoot: TITLE_SIZE * MEET_HEADER.iconOvershoot,
  headerGap: px(20),
  /** Extra room between the header and the order of events under it. */
  orderGapAbove: px(14),
  /** A table row, an athlete's event (or an event's athlete); tight, so more fit a page. */
  rowHeight: px(21.5),
  /** A relay's swimmers, on a line of their own under its row. */
  sublineHeight: px(12.5),
  sublineSize: px(10.25),
  textSize: px(12),
  /** The least room between two columns; the page's spare width widens every gap alike. */
  columnGap: px(16),
  /** Past these the group's name and the lead are cut short; the meet is cut down to meetMin first. */
  groupMax: px(220),
  leadMax: px(220),
  meetMin: px(110),
  /** Between an event's name and its cut. */
  metaGap: px(8),
  /** The column labels atop each page's table, in small grey caps. */
  labelRowHeight: px(23),
  columnLabelSize: px(9.25),
  columnLabelCharSpace: px(0.6),
  /** Event number badges, like the roster summary PDF's, sized to fit a row. */
  badgeSize: px(15.75),
  badgeTextSize: px(8.25),
  badgeGap: px(6),
  footerSize: px(10),
}

/**
 * Nationals qualifiers as a Letter PDF, matching the page's view: one table, after the Nationals
 * order of events when the season has one, grouped per athlete (their cuts) or per event (its
 * qualifiers fastest first). The group's name sits in the first column on its first row, then each
 * swim's event (or athlete), time, margin under the cut, last year's rank, meet and date, under
 * labels atop each page. A group stays on one page unless it's taller than a page, when it carries
 * its name over with "(cont.)".
 */
export function buildQualifiersPdf(input: QualifiersPdfInput): jsPDF {
  const doc = new jsPDF({ unit: "pt", format: "letter", orientation: "portrait" })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const left = M.margin
  const right = pageWidth - M.margin
  const contentBottom = pageHeight - M.margin
  const footerBaseline = pageHeight - px(20)

  doc.setProperties({
    title: `${input.title} - ${EYEBROW}`,
    author: "SwimBuzz",
    creator: "SwimBuzz",
  })

  function setType(style: "normal" | "bold", size: number, color: RGB = INK) {
    doc.setFont("helvetica", style)
    doc.setFontSize(size)
    doc.setTextColor(...color)
  }

  /** Text cut to `maxWidth` with an ellipsis, in the current font. */
  function fit(raw: string, maxWidth: number, charSpace = 0): string {
    const text = pdfText(raw)
    const width = (value: string) => doc.getTextWidth(value) + Math.max(0, value.length - 1) * charSpace
    // A hair of slack: columns sized exactly to their widest entry lose a little to rounding.
    if (width(text) <= maxWidth + 0.01) return text
    let cut = text
    while (cut.length > 0 && width(`${cut}…`) > maxWidth) cut = cut.slice(0, -1)
    return `${cut.trimEnd()}…`
  }

  const baselineIn = (top: number, height: number, size: number) => top + height / 2 + size * 0.35

  /** A gold event number badge, centered in the band from `top` of `height`; returns its width. */
  function badge(number: number, x: number, top: number, height: number, size: number, textSize: number): number {
    setType("bold", textSize, ACCENT)
    // Two-digit numbers stay circles; three digits stretch into a pill.
    const width = Math.max(size, doc.getTextWidth(String(number)) + px(6))
    const badgeTop = top + (height - size) / 2
    doc.setDrawColor(...ACCENT_BORDER)
    doc.setFillColor(...ACCENT_BG)
    doc.setLineWidth(0.75)
    doc.roundedRect(x, badgeTop, width, size, size / 2, size / 2, "FD")
    doc.text(String(number), x + width / 2, baselineIn(badgeTop, size, textSize), { align: "center" })
    return width
  }

  /** Room a badge takes before the text after it. */
  const badgeRoom = (eventNumber: number | null | undefined) => (eventNumber ? M.badgeSize + M.badgeGap : 0)

  /** Regular Helvetica stroked a touch, to read as a medium weight; the group's name. */
  const mediumWidth = (value: string) => doc.getTextWidth(value) + value.length * MEDIUM_CHAR_SPACE
  function drawMedium(value: string, x: number, baseline: number) {
    doc.setDrawColor(...INK)
    doc.setLineWidth(MEDIUM_STROKE)
    doc.text(value, x, baseline, { renderingMode: "fillThenStroke", charSpace: MEDIUM_CHAR_SPACE })
  }

  // ---- columns: each as wide as its widest entry or label, the room left spread between them ----

  const allRows = input.sections.flatMap((section) => section.rows)
  // The rows the lead column is sized to: a squeezed lead is cut to fit rather than widen it.
  const sizingRows = allRows.filter((row) => !row.squeezeLead)
  // Last year's Nationals place after the margin, when any row has one.
  const showPlace = allRows.some((row) => row.place)
  const rankHead = (input.rankLabel || "Rank") + (input.rankNote ? "*" : "")
  const labelWidth = (text: string) => {
    setType("bold", M.columnLabelSize)
    const label = pdfText(text.toUpperCase())
    return doc.getTextWidth(label) + Math.max(0, label.length - 1) * M.columnLabelCharSpace
  }
  const widest = (label: string, values: string[], style: "normal" | "bold" = "normal", extra: number[] = []) => {
    const labelRoom = labelWidth(label)
    setType(style, M.textSize)
    return Math.max(labelRoom, ...values.map((value, i) => doc.getTextWidth(pdfText(value)) + (extra[i] ?? 0)))
  }
  setType("normal", M.textSize)
  const groupWidths = input.sections.map((section) => {
    const meta = section.meta ? M.metaGap + doc.getTextWidth(pdfText(section.meta)) : 0
    return badgeRoom(section.eventNumber) + mediumWidth(pdfText(section.title)) + meta
  })
  const columns = {
    group: Math.min(M.groupMax, Math.max(labelWidth(input.groupLabel), ...groupWidths)),
    lead: Math.min(
      M.leadMax,
      widest(
        input.leadLabel,
        sizingRows.map((row) => row.lead),
        "normal",
        sizingRows.map((row) => badgeRoom(row.eventNumber))
      )
    ),
    time: widest("Time", allRows.map((row) => row.time), "bold"),
    margin: widest("Margin", allRows.map((row) => row.margin)),
    place: showPlace ? widest(rankHead, allRows.map((row) => row.place || "—")) : 0,
    meet: widest("Meet", allRows.map((row) => row.meet)),
    date: widest("Date", allRows.map((row) => row.date)),
  }
  const gapCount = showPlace ? 6 : 5
  let slack = right - left - Object.values(columns).reduce((sum, width) => sum + width, 0) - gapCount * M.columnGap
  if (slack < 0) {
    // Too wide: the meet gives up room first, then the group and lead share the rest (cut short).
    const meetGive = Math.min(-slack, Math.max(0, columns.meet - M.meetMin))
    columns.meet -= meetGive
    slack += meetGive
    if (slack < 0) {
      const both = columns.group + columns.lead
      columns.group += (slack * columns.group) / both
      columns.lead += (slack * columns.lead) / both
      slack = 0
    }
  }
  // The room left widens every gap alike, so the date ends at the right edge and no one gap opens wide.
  const gap = M.columnGap + slack / gapCount
  const leadX = left + columns.group + gap
  const timeX = leadX + columns.lead + gap
  const marginX = timeX + columns.time + gap
  const placeX = marginX + columns.margin + gap
  const meetX = placeX + (showPlace ? columns.place + gap : 0)
  const dateX = meetX + columns.meet + gap

  // ---- header (first page only) ----

  // Like the meet PDFs' headers: the meet's icon spans the eyebrow's capitals to the details'
  // baseline, reaching a little past both, with the text beside it.
  let textX = left
  if (input.iconPng) {
    const headerHeight =
      M.eyebrowSize * HELVETICA_CAP_HEIGHT +
      M.titleGapAbove +
      M.titleSize * HELVETICA_CAP_HEIGHT +
      M.titleGapBelow +
      M.detailsSize * HELVETICA_CAP_HEIGHT
    const iconSize = headerHeight + M.iconOvershoot * 2
    try {
      doc.addImage(input.iconPng, "PNG", left, M.margin - M.iconOvershoot, iconSize, iconSize)
      textX = left + iconSize + M.iconGap
    } catch {
      // Unreadable image: leave the icon out.
    }
  }
  setType("bold", M.eyebrowSize, ACCENT)
  let baseline = M.margin + M.eyebrowSize * HELVETICA_CAP_HEIGHT
  doc.text(EYEBROW.toUpperCase(), textX, baseline, { charSpace: M.eyebrowCharSpace })
  setType("bold", M.titleSize)
  baseline += M.titleGapAbove + M.titleSize * HELVETICA_CAP_HEIGHT
  doc.text(fit(input.title, right - textX), textX, baseline)
  setType("normal", M.detailsSize, INK_SECONDARY)
  baseline += M.titleGapBelow + M.detailsSize * HELVETICA_CAP_HEIGHT
  doc.text(fit(input.details, right - textX), textX, baseline)
  let y = baseline + M.headerGap

  // The Nationals order of events, a session per row with last year's times, before the qualifiers.
  /** The pages the order of events reaches, whose footers explain its heads' "*". */
  let notePages = 0
  /** The pages the order of events has to itself, before the qualifiers'. */
  let orderPages = 0
  let orderDrawn = false
  if (input.eventOrder) {
    const orderTop = y + M.orderGapAbove
    const bottom = drawEventOrderTimesPdf(doc, input.eventOrder, {
      top: orderTop,
      pageLeft: left,
      pageRight: right,
      contentBottom,
      pageTop: M.margin,
      fit,
      placeTimes: input.placeTimes,
      cutTime: input.cutTime,
      markPlaceTimes: Boolean(input.placeTimesNote),
    })
    if (bottom !== orderTop) {
      orderDrawn = true
      y = bottom + M.headerGap
      orderPages = doc.getNumberOfPages()
      if (input.placeTimesNote) notePages = orderPages
    }
  }

  if (input.sections.length === 0) {
    setType("normal", M.textSize, INK_SECONDARY)
    doc.text(fit(input.emptyMessage, right - left), left, y + M.textSize)
    drawFooters()
    return doc
  }

  // Whether the table's last line is the labels' rule, which tops the next group in place of its own.
  let afterLabels = true

  function newPage() {
    doc.addPage()
    y = M.margin
    drawColumnLabels()
  }

  /** The columns' labels in small grey caps over a rule, atop each page's table. */
  function drawColumnLabels() {
    const baseline = baselineIn(y, M.labelRowHeight, M.columnLabelSize)
    setType("bold", M.columnLabelSize, INK_TERTIARY)
    const label = (text: string, x: number, width: number) =>
      doc.text(fit(text.toUpperCase(), width, M.columnLabelCharSpace), x, baseline, {
        charSpace: M.columnLabelCharSpace,
      })
    label(input.groupLabel, left, columns.group)
    label(input.leadLabel, leadX, columns.lead)
    label("Time", timeX, columns.time)
    label("Margin", marginX, columns.margin)
    if (showPlace) label(rankHead, placeX, columns.place)
    label("Meet", meetX, columns.meet)
    label("Date", dateX, columns.date)
    y += M.labelRowHeight
    doc.setDrawColor(...BORDER)
    doc.setLineWidth(0.75)
    doc.line(left, y, right, y)
    afterLabels = true
  }

  /**
   * The group's name in the first column, on its first row on the page: an athlete's name, or an
   * event's badge, name and cut. Carried over to a new page, the name ends in "(cont.)" instead of
   * the cut, after a long name cut short so it always shows.
   */
  function drawGroupName(section: QualifiersPdfSection, continued: boolean) {
    const at = baselineIn(y, M.rowHeight, M.textSize)
    let x = left
    if (section.eventNumber) x += badge(section.eventNumber, x, y, M.rowHeight, M.badgeSize, M.badgeTextSize) + M.badgeGap
    setType("normal", M.textSize)
    const after = pdfText(continued ? " (cont.)" : section.meta ? ` ${section.meta}` : "")
    const afterWidth = doc.getTextWidth(after) + (!continued && section.meta ? M.metaGap - doc.getTextWidth(" ") : 0)
    const name = fit(section.title, left + columns.group - x - afterWidth, MEDIUM_CHAR_SPACE)
    drawMedium(name, x, at)
    if (after) {
      setType("normal", M.textSize, INK_SECONDARY)
      doc.text(after.trimStart(), x + mediumWidth(name) + (continued ? doc.getTextWidth(" ") : M.metaGap), at)
    }
  }

  /** A row's height: a relay's swimmers line makes it taller. */
  const rowHeight = (row: QualifiersPdfRow | undefined) => M.rowHeight + (row?.subline ? M.sublineHeight : 0)

  function drawRow(row: QualifiersPdfRow) {
    const at = baselineIn(y, M.rowHeight, M.textSize)
    const top = y
    let x = leadX
    if (row.eventNumber) x += badge(row.eventNumber, x, y, M.rowHeight, M.badgeSize, M.badgeTextSize) + M.badgeGap
    setType("normal", M.textSize)
    doc.text(fit(row.lead, leadX + columns.lead - x), x, at)
    setType("bold", M.textSize)
    doc.text(fit(row.time, columns.time), timeX, at)
    setType("normal", M.textSize, row.marginOver ? INK_TERTIARY : SUCCESS)
    doc.text(fit(row.margin, columns.margin), marginX, at)
    setType("normal", M.textSize, INK_SECONDARY)
    // No place known: "—"; a row that never has one (a relay) passes "" and leaves it blank.
    if (showPlace) doc.text(fit(row.place ?? "—", columns.place), placeX, at)
    doc.text(fit(row.meet, columns.meet), meetX, at)
    doc.text(fit(row.date, columns.date), dateX, at)
    if (row.subline) {
      setType("normal", M.sublineSize, INK_TERTIARY)
      doc.text(fit(row.subline, right - leadX), leadX, top + M.rowHeight + M.sublineSize * 0.55)
    }
    y += rowHeight(row)
  }

  // The order of events has the first page (or pages) to itself: the qualifiers start on a fresh one.
  if (orderDrawn) newPage()
  else drawColumnLabels()
  input.sections.forEach((section) => {
    // Keep a group on one page: one that doesn't fit what's left starts the next page. Only a
    // group taller than a whole page breaks, keeping its name with at least its first row.
    const height = section.rows.reduce((sum, row) => sum + rowHeight(row), 0)
    const fitsOnAPage = M.margin + M.labelRowHeight + height <= contentBottom
    if (y + (fitsOnAPage ? height : rowHeight(section.rows[0])) > contentBottom) newPage()
    // A darker rule between groups; the labels' rule already tops a page's first.
    if (!afterLabels) {
      doc.setDrawColor(...GROUP_RULE)
      doc.setLineWidth(0.75)
      doc.line(left, y, right, y)
    }
    drawGroupName(section, false)
    section.rows.forEach((row, rowIndex) => {
      if (rowIndex > 0) {
        if (y + rowHeight(row) > contentBottom) {
          newPage()
          drawGroupName(section, true)
        } else {
          // Rows within a group are ruled from the lead on, leaving the group's name column open.
          doc.setDrawColor(...BORDER)
          doc.setLineWidth(0.5)
          doc.line(leadX, y, right, y)
        }
      }
      drawRow(row)
    })
    afterLabels = false
  })

  drawFooters()
  return doc

  function drawFooters() {
    const pages = doc.getNumberOfPages()
    for (let page = 1; page <= pages; page++) {
      doc.setPage(page)
      setType("normal", M.footerSize, INK_TERTIARY)
      const pageLabel = `${page} / ${pages}`
      doc.text(pageLabel, right, footerBaseline, { align: "right" })
      let rightEdge = right - doc.getTextWidth(pageLabel)
      // The order of events' pages explain its heads' "*"; the qualifiers' explain the rank label's.
      const note =
        input.placeTimesNote && page <= notePages
          ? input.placeTimesNote
          : input.rankNote && showPlace && page > orderPages
            ? input.rankNote
            : null
      if (note) {
        rightEdge -= px(16)
        doc.text(`*${note}`, rightEdge, footerBaseline, { align: "right" })
        rightEdge -= doc.getTextWidth(`*${note}`)
      }
      doc.text(fit(input.title, rightEdge - left - px(16)), left, footerBaseline)
    }
  }
}
