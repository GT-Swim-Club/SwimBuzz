import type { jsPDF } from "jspdf"
import { cleanEventName } from "@/lib/meet/meet-event-order"
import type { EventOrderWithHeats } from "@/lib/meet/event-heats"
import type { PlaceTimes } from "@/lib/meet/place-times"

type RGB = [number, number, number]

// Light-theme brand tokens (variables.css); the PDFs are always printed on white.
const ACCENT: RGB = [140, 107, 56]
const ACCENT_BORDER: RGB = [203, 188, 165]
const ACCENT_BG: RGB = [244, 240, 235]
const INK: RGB = [31, 31, 31]
const INK_SECONDARY: RGB = [89, 89, 89]
const INK_TERTIARY: RGB = [140, 140, 140]
const BORDER: RGB = [234, 234, 234]
const BORDER_SUBTLE: RGB = [228, 228, 231]
const WHITE: RGB = [255, 255, 255]

/** CSS px → PDF pt at 96dpi. */
const px = (n: number) => n * 0.75

const M = {
  maxColumns: 2,
  gap: px(10),
  radius: px(8),
  // Column heads like the roster summary PDF's "SEED" tag, rows like its row labels.
  sessionHeight: px(28),
  sessionSize: px(11),
  headHeight: px(20),
  headSize: px(9),
  rowHeight: px(21),
  rowSize: px(13),
  numberWidth: px(40),
  padX: px(10),
  /** From the WOMEN / MEN head to the HEATS head beside it. */
  heatsGap: px(12),
  /** A lone session's table, centered: this much wider than a half-page column. */
  soloScale: 1.15,
  /** A full-width times table's rows: three times a side leave room for bigger type than the two-up tables'. */
  timesRowHeight: px(26),
  timesRowSize: px(15),
  /** Between a full-width table's number, heats and time columns. */
  timesGap: px(10),
  /** A full-width table's times, a step under its events. */
  timesSize: px(14),
  /** A full-width table's session strip and column heads, a step up to sit with its bigger rows. */
  timesSessionHeight: px(31),
  timesSessionSize: px(12.5),
  timesHeadHeight: px(22),
  timesHeadSize: px(10),
  /** Between full-width tables, a touch more than the two-up ones'. */
  timesTableGap: px(16),
}

type Fit = (value: string, maxWidth: number, charSpace?: number) => string

function setTypeOn(doc: jsPDF, style: "normal" | "bold", size: number, color: RGB = INK) {
  doc.setFont("helvetica", style)
  doc.setFontSize(size)
  doc.setTextColor(...color)
}

const centeredBaseline = (boxTop: number, height: number, size: number) => boxTop + height / 2 + size * 0.35

/** A session's own label, not the generic one an order of events with no sessions gets. */
const labelled = (label: string) => label.trim().toLowerCase() !== "order of events"

/**
 * A session's gold-tinted title strip across the top of its box (the box's rounded top corners,
 * like the event badges), its label in gold capitals centered over the table. Returns the strip's
 * bottom.
 */
function drawSessionStrip(
  doc: jsPDF,
  label: string,
  x: number,
  top: number,
  width: number,
  fit: Fit,
  { height = M.sessionHeight, size = M.sessionSize }: { height?: number; size?: number } = {}
): number {
  doc.setFillColor(...ACCENT_BG)
  doc.roundedRect(x, top, width, height + M.radius, M.radius, M.radius, "F")
  doc.setFillColor(...WHITE)
  doc.rect(x, top + height, width, M.radius, "F")
  const charSpace = px(0.8)
  setTypeOn(doc, "bold", size, ACCENT)
  const title = fit(label.toUpperCase(), width - M.padX * 2, charSpace)
  const titleWidth = doc.getTextWidth(title) + title.length * charSpace
  doc.text(title, x + (width - titleWidth) / 2, centeredBaseline(top, height, size), { charSpace })
  const bottom = top + height
  doc.setDrawColor(...ACCENT_BORDER)
  doc.setLineWidth(0.75)
  doc.line(x, bottom, x + width, bottom)
  return bottom
}

export type EventOrderPdfLayout = {
  /** Where the section starts. */
  top: number
  pageLeft: number
  pageRight: number
  /** A half-page column's width, and the gap between the two columns. */
  columnWidth: number
  columnGap: number
  /** The lowest the section may reach on this page before it moves to a fresh one. */
  contentBottom: number
  /** A fresh page's top. */
  pageTop: number
  /** Text cut to `maxWidth` with an ellipsis, in the current font (plus any letter spacing). */
  fit: Fit
}

/**
 * A meet's order of events: each session a bordered table (Women # | Event | Men #, with a HEATS
 * column beside each number when a heat sheet gives counts), two sessions across in the page's
 * half-page columns. Moves to a fresh page when it doesn't fit under `top`. Returns the y just
 * below the section (`top` when there's nothing to draw).
 */
export function drawEventOrderPdf(doc: jsPDF, order: EventOrderWithHeats, layout: EventOrderPdfLayout): number {
  const { top, pageLeft, pageRight, columnWidth, columnGap, contentBottom, pageTop, fit } = layout
  const sessions = order.sessions.filter((session) => session.rows.length > 0)
  if (sessions.length === 0) return top

  const setType = (style: "normal" | "bold", size: number, color: RGB = INK) => setTypeOn(doc, style, size, color)

  const width = sessions.length === 1 ? columnWidth * M.soloScale : columnWidth
  type Session = EventOrderWithHeats["sessions"][number]
  const boxHeight = (session: Session) =>
    (labelled(session.label) ? M.sessionHeight : 0) + M.headHeight + (session.rows.length + session.rows.filter((row) => row.breakMinutes).length) * M.rowHeight

  /** One session's box at (x, yy). */
  function drawBox(session: Session, x: number, yy: number) {
    const height = boxHeight(session)
    let rowTop = yy
    if (labelled(session.label)) rowTop = drawSessionStrip(doc, session.label, x, yy, width, fit)
    // Column heads like the "SEED" tag.
    const headBaseline = centeredBaseline(rowTop, M.headHeight, M.headSize)
    const headSpace = px(1)
    setType("bold", M.headSize, INK_TERTIARY)
    const headWidth = (head: string) => doc.getTextWidth(head) + head.length * headSpace
    doc.text("WOMEN", x + M.padX, headBaseline, { charSpace: headSpace })
    const eventHead = "EVENT"
    doc.text(eventHead, x + (width - headWidth(eventHead)) / 2, headBaseline, { charSpace: headSpace })
    const menHead = "MEN"
    doc.text(menHead, x + width - M.padX - headWidth(menHead), headBaseline, { charSpace: headSpace })
    // Heat counts, when a heat sheet gives any: a HEATS column inside each event-number column,
    // the same distance in from both sides.
    const heatsHead = "HEATS"
    const hasHeats = session.rows.some((row) => row.womenHeats != null || row.menHeats != null)
    const heatsInset = M.padX + Math.max(headWidth("WOMEN"), headWidth(menHead)) + M.heatsGap
    const heatsWidth = headWidth(heatsHead)
    const womenHeatsCenter = x + heatsInset + heatsWidth / 2
    const menHeatsCenter = x + width - heatsInset - heatsWidth / 2
    if (hasHeats) {
      doc.text(heatsHead, womenHeatsCenter - heatsWidth / 2, headBaseline, { charSpace: headSpace })
      doc.text(heatsHead, menHeatsCenter - heatsWidth / 2, headBaseline, { charSpace: headSpace })
    }
    const eventInset = hasHeats ? heatsInset + heatsWidth + M.heatsGap / 2 : M.padX + M.numberWidth
    rowTop += M.headHeight
    doc.setDrawColor(...BORDER)
    doc.setLineWidth(0.75)
    doc.line(x, rowTop, x + width, rowTop)
    session.rows.forEach((row, r) => {
      if (r > 0) {
        doc.setDrawColor(...BORDER_SUBTLE)
        doc.setLineWidth(0.5)
        doc.line(x, rowTop, x + width, rowTop)
      }
      const rowBaseline = centeredBaseline(rowTop, M.rowHeight, M.rowSize)
      // Event numbers in the badges' gold, events like row labels.
      setType("bold", M.rowSize, ACCENT)
      if (row.women != null) doc.text(String(row.women), x + M.padX, rowBaseline)
      if (row.men != null) doc.text(String(row.men), x + width - M.padX, rowBaseline, { align: "right" })
      setType("normal", M.rowSize, INK_SECONDARY)
      if (row.womenHeats != null) doc.text(String(row.womenHeats), womenHeatsCenter, rowBaseline, { align: "center" })
      if (row.menHeats != null) doc.text(String(row.menHeats), menHeatsCenter, rowBaseline, { align: "center" })
      setType("normal", M.rowSize, INK)
      const event = fit(cleanEventName(row.event), width - eventInset * 2)
      doc.text(event, x + width / 2, rowBaseline, { align: "center" })
      rowTop += M.rowHeight
      if (!row.breakMinutes) return
      doc.setDrawColor(...BORDER_SUBTLE)
      doc.setLineWidth(0.5)
      doc.line(x, rowTop, x + width, rowTop)
      setType("bold", M.rowSize, ACCENT)
      const breakBaseline = centeredBaseline(rowTop, M.rowHeight, M.rowSize)
      doc.text(`${row.breakMinutes} Min Break`, x + width / 2, breakBaseline, { align: "center" })
      rowTop += M.rowHeight
    })
    doc.setDrawColor(...ACCENT_BORDER)
    doc.setLineWidth(0.75)
    doc.roundedRect(x, yy, width, height, M.radius, M.radius, "S")
  }

  // Down the left column, then the right: split where the columns come out most even, in order.
  const stackHeight = (list: Session[]) =>
    list.reduce((sum, session, i) => sum + (i > 0 ? M.gap : 0) + boxHeight(session), 0)
  let split = sessions.length
  let best = Infinity
  for (let k = 1; k <= sessions.length && M.maxColumns > 1; k++) {
    const tallest = Math.max(stackHeight(sessions.slice(0, k)), stackHeight(sessions.slice(k)))
    if (tallest < best) {
      best = tallest
      split = k
    }
  }
  const stacks = [sessions.slice(0, split), sessions.slice(split)]
  const height = Math.max(...stacks.map(stackHeight))
  let yy = top
  // Too tall for what's left under the header: start it on a fresh page.
  if (yy + height > contentBottom && yy > pageTop) {
    doc.addPage()
    yy = pageTop
  }
  // A lone session is centered on the page; several fill the columns from the left.
  const firstX = sessions.length === 1 ? pageLeft + (pageRight - pageLeft - width) / 2 : pageLeft
  stacks.forEach((stack, column) => {
    const x = firstX + column * (width + columnGap)
    let boxTop = yy
    for (const session of stack) {
      drawBox(session, x, boxTop)
      boxTop += boxHeight(session) + M.gap
    }
  })
  return yy + height
}

export type EventOrderTimesPdfLayout = {
  /** Where the section starts. */
  top: number
  pageLeft: number
  pageRight: number
  /** The lowest a session may reach on a page before it moves to a fresh one. */
  contentBottom: number
  /** A fresh page's top. */
  pageTop: number
  fit: Fit
  /** A row's times for one side (F = the women's numbers, M = the men's), or null for none. */
  placeTimes?: ((gender: "F" | "M", event: string) => PlaceTimes | null) | null
  /** A row's Nationals cut for one side ("25.99"), in the column next to the event; null for none. */
  cutTime?: ((gender: "F" | "M", event: string) => string | null) | null
  /** Marks last season's place-time heads with a "*" (CHAMP* 8TH* …), for a footnote saying where they're from. */
  markPlaceTimes?: boolean
}

/** "400 Individual Medley" → "400 IM", "4x200 Freestyle Relay" → "4x200 Free Relay". */
function shortEventName(event: string): string {
  return event
    .replace(/\bIndividual Medley\b/i, "IM")
    .replace(/\bFreestyle\b/i, "Free")
    .replace(/\bBackstroke\b/i, "Back")
    .replace(/\bBreaststroke\b/i, "Breast")
    .replace(/\bButterfly\b/i, "Fly")
}

/** One side's times for a row: last season's place times and this season's Nationals cut. */
type SideTimes = PlaceTimes & { cut: string | null }

/**
 * Each side's time columns, outside in: Women # … CHAMP 24TH CUT | EVENT | CUT 24TH CHAMP … Men #.
 * The champion's is last season's final, 24th its prelims' (`markPlaceTimes` footnotes them): the
 * last spot in the C final; the cut, this season's and the slowest, sits next to the event.
 */
const TIME_COLUMNS = [
  { head: "CHAMP", place: true, pick: (t: PlaceTimes) => t.champion },
  { head: "24TH", place: true, pick: (t: PlaceTimes) => t.twentyFourth },
  { head: "CUT", place: false, pick: (t: SideTimes) => t.cut },
] as const

/** In a time column without a time, like the qualifiers' rank column's "—". */
const MISSING_TIME = "—"

/** The footnote mark after a place-time head. */
const PLACE_TIMES_MARK = "*"

/**
 * A meet's order of events one session per row, each a full-width bordered table mirrored around
 * the event: the women's number (and heat count, when a heat sheet gives any) then `placeTimes`'
 * champion and 24th place times and the cut on the left, the men's the other way round on the right.
 * Every table shares its columns so they line up down the page; a missing time stays blank. A
 * session that doesn't fit what's left of a page starts the next. Returns the y just below the
 * section (`top` when there's nothing to draw).
 */
export function drawEventOrderTimesPdf(
  doc: jsPDF,
  order: EventOrderWithHeats,
  layout: EventOrderTimesPdfLayout
): number {
  const { top, pageLeft, pageRight, contentBottom, pageTop, fit } = layout
  const sessions = order.sessions.filter((session) => session.rows.length > 0)
  if (sessions.length === 0) return top
  const setType = (style: "normal" | "bold", size: number, color: RGB = INK) => setTypeOn(doc, style, size, color)
  const width = pageRight - pageLeft
  const headSpace = px(1)
  const headWidth = (head: string) => {
    setType("bold", M.timesHeadSize)
    return doc.getTextWidth(head) + head.length * headSpace
  }

  type Row = EventOrderWithHeats["sessions"][number]["rows"][number]
  const rows = sessions.flatMap((session) => session.rows)
  const timesFor = (row: Row, gender: "F" | "M") => {
    const number = gender === "F" ? row.women : row.men
    if (number == null) return null
    const times = layout.placeTimes?.(gender, row.event) ?? null
    const cut = layout.cutTime?.(gender, row.event) ?? null
    if (!times && !cut) return null
    return {
      champion: null,
      eighth: null,
      sixteenth: null,
      twentyFourth: null,
      ...times,
      cut,
    } satisfies SideTimes
  }
  const allTimes = rows.flatMap((row) => [timesFor(row, "F"), timesFor(row, "M")])
  const showTimes = allTimes.some((t) => t && TIME_COLUMNS.some((column) => column.pick(t)))
  const showHeats = rows.some((row) => row.womenHeats != null || row.menHeats != null)

  // Column widths, shared by every session: each as wide as its head or widest entry.
  const widestNumberHead = Math.max(headWidth("WOMEN"), headWidth("MEN"))
  setType("bold", M.timesRowSize)
  const numberWidth = Math.max(
    widestNumberHead,
    ...rows.flatMap((row) => [row.women, row.men]).map((n) => (n != null ? doc.getTextWidth(String(n)) : 0))
  )
  const heatsWidth = headWidth("HEATS")
  const marked = (column: (typeof TIME_COLUMNS)[number]) => Boolean(layout.markPlaceTimes && column.place)
  // Heads measured first: headWidth switches to the head font, and times are measured in the row's.
  const widestTimeHead = Math.max(
    ...TIME_COLUMNS.map((column) => headWidth(column.head + (marked(column) ? PLACE_TIMES_MARK : "")))
  )
  setType("normal", M.timesSize)
  const timeWidth = Math.max(
    widestTimeHead,
    ...allTimes.flatMap((t) =>
      t ? TIME_COLUMNS.map((column) => (column.pick(t) ? doc.getTextWidth(column.pick(t)!) : 0)) : []
    )
  )
  const gap = M.timesGap
  /** Each column's center, measured in from its side's edge. */
  const numberInset = M.padX
  const heatsCenter = numberInset + numberWidth + gap + heatsWidth / 2
  const firstTimeCenter = numberInset + numberWidth + (showHeats ? gap + heatsWidth : 0) + gap + timeWidth / 2
  const timeCenters = TIME_COLUMNS.map((_, i) => firstTimeCenter + i * (timeWidth + gap))
  const sideWidth = showTimes
    ? firstTimeCenter + (TIME_COLUMNS.length - 1) * (timeWidth + gap) + timeWidth / 2 + gap
    : showHeats
      ? heatsCenter + heatsWidth / 2 + gap
      : numberInset + M.numberWidth
  const eventWidth = width - sideWidth * 2
  // Events by their short names ("400 IM", "4x200 Free Relay") when any full name runs out of room.
  setType("normal", M.timesRowSize)
  const shortEvents = rows.some((row) => doc.getTextWidth(cleanEventName(row.event)) > eventWidth - M.padX)
  const eventName = (event: string) => (shortEvents ? shortEventName(cleanEventName(event)) : cleanEventName(event))

  const boxHeight = (session: (typeof sessions)[number]) =>
    (labelled(session.label) ? M.timesSessionHeight : 0) + M.timesHeadHeight + session.rows.length * M.timesRowHeight

  let y = top
  sessions.forEach((session, index) => {
    if (index > 0) y += M.timesTableGap
    const height = boxHeight(session)
    if (y + height > contentBottom && y > pageTop) {
      doc.addPage()
      y = pageTop
    }
    const x = pageLeft
    const left = (inset: number) => x + inset
    const right = (inset: number) => x + width - inset
    let rowTop = labelled(session.label)
      ? drawSessionStrip(doc, session.label, x, y, width, fit, {
          height: M.timesSessionHeight,
          size: M.timesSessionSize,
        })
      : y

    // Column heads like the "SEED" tag.
    const headBaseline = centeredBaseline(rowTop, M.timesHeadHeight, M.timesHeadSize)
    const centered = (head: string, cx: number) =>
      doc.text(head, cx - headWidth(head) / 2, headBaseline, { charSpace: headSpace })
    setType("bold", M.timesHeadSize, INK_TERTIARY)
    doc.text("WOMEN", left(numberInset), headBaseline, { charSpace: headSpace })
    doc.text("MEN", right(numberInset) - headWidth("MEN"), headBaseline, { charSpace: headSpace })
    centered("EVENT", x + width / 2)
    if (showHeats) {
      centered("HEATS", left(heatsCenter))
      centered("HEATS", right(heatsCenter))
    }
    if (showTimes) {
      TIME_COLUMNS.forEach((column, i) => {
        for (const cx of [left(timeCenters[i]), right(timeCenters[i])]) {
          centered(column.head, cx)
          // The mark hangs after the centered head, so marked and unmarked heads line up over their times.
          if (marked(column)) doc.text(PLACE_TIMES_MARK, cx + headWidth(column.head) / 2, headBaseline)
        }
      })
    }
    rowTop += M.timesHeadHeight
    doc.setDrawColor(...BORDER)
    doc.setLineWidth(0.75)
    doc.line(x, rowTop, x + width, rowTop)

    session.rows.forEach((row, r) => {
      if (r > 0) {
        doc.setDrawColor(...BORDER_SUBTLE)
        doc.setLineWidth(0.5)
        doc.line(x, rowTop, x + width, rowTop)
      }
      const baseline = centeredBaseline(rowTop, M.timesRowHeight, M.timesRowSize)
      // Event numbers in the badges' gold, events like row labels.
      setType("bold", M.timesRowSize, ACCENT)
      if (row.women != null) doc.text(String(row.women), left(numberInset), baseline)
      if (row.men != null) doc.text(String(row.men), right(numberInset), baseline, { align: "right" })
      setType("normal", M.timesRowSize, INK_SECONDARY)
      if (row.womenHeats != null) doc.text(String(row.womenHeats), left(heatsCenter), baseline, { align: "center" })
      if (row.menHeats != null) doc.text(String(row.menHeats), right(heatsCenter), baseline, { align: "center" })
      if (showTimes) {
        for (const [gender, at] of [["F", left], ["M", right]] as const) {
          // A side without the event stays blank; one with it shows a dash for each missing time.
          if ((gender === "F" ? row.women : row.men) == null) continue
          const times = timesFor(row, gender)
          TIME_COLUMNS.forEach((column, i) => {
            const value = times ? column.pick(times) : null
            // Every time in the same ink; only a missing one's dash is muted.
            setType("normal", M.timesSize, value ? INK : INK_TERTIARY)
            doc.text(value || MISSING_TIME, at(timeCenters[i]), baseline, { align: "center" })
          })
        }
      }
      // A name a little too long shrinks (to 85%) before it's cut short.
      const name = eventName(row.event)
      setType("normal", M.timesRowSize, INK)
      const room = eventWidth - M.padX
      const nameWidth = doc.getTextWidth(name)
      if (nameWidth > room) setType("normal", Math.max(M.timesRowSize * 0.85, (M.timesRowSize * room) / nameWidth), INK)
      doc.text(fit(name, room), x + width / 2, baseline, { align: "center" })
      rowTop += M.timesRowHeight
    })
    doc.setDrawColor(...ACCENT_BORDER)
    doc.setLineWidth(0.75)
    doc.roundedRect(x, y, width, height, M.radius, M.radius, "S")
    y += height
  })
  return y
}
