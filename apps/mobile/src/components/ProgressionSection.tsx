import { useMemo, useRef, useState } from "react"
import {
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type GestureResponderEvent,
} from "react-native"
import Svg, { Circle, Line, Polyline, Text as SvgText } from "react-native-svg"
import {
  PROGRESSION_WINDOW_MS,
  formatMonthYear,
  formatProgressionAxisTime,
  formatTime,
  markUnofficial,
  progressionBests,
  progressionDotRadius,
  progressionTimeAxis,
  progressionWindowed,
  progressionYearTicks,
} from "@swimbuzz/shared"
import { Muted, usePalette } from "@swimbuzz/ui"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"

/** A swim as the athlete payload carries it. */
export type ProgressionSwimRow = {
  id?: string
  event?: string
  course?: string
  timeMs?: number
  date?: string
  meet?: string
  meetRef?: { name?: string; unofficial?: boolean } | null
}

type Swim = {
  id: string
  event: string
  course: string
  timeMs: number
  date: string
  meet: string
  /** Swum at an unofficial meet (intrasquad): a hollow dot and "*22.31". */
  unofficial: boolean
}

type Point = { swim: Swim; x: number; y: number }

const PLOT_H = 180
const PAD_TOP = 24
const PAD_BOTTOM = 8
const PAD_X = 10
const Y_AXIS_W = 46
const X_AXIS_H = 20
const YEAR_LABEL_GAP = 40
const END_LABEL_W = 58

function toSwim(row: ProgressionSwimRow, index: number): Swim | null {
  if (!row.event || !row.course || typeof row.timeMs !== "number" || !row.date) return null
  if (Number.isNaN(Date.parse(row.date))) return null
  return {
    id: row.id ?? `${index}-${row.event}-${row.timeMs}`,
    event: row.event,
    course: row.course,
    timeMs: row.timeMs,
    date: row.date,
    meet: row.meetRef?.name || row.meet || "",
    unofficial: row.meetRef?.unofficial === true,
  }
}

/** Oldest first; on the same day the slower swim first, so a prelims → finals drop reads as a best. */
function chronological(a: Swim, b: Swim): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1
  return b.timeMs - a.timeMs
}

/** Swims this close together sideways share a date column, where the finger's height picks between them. */
const SAME_COLUMN = 4

/** The swim under a finger: the nearest date, then the nearest height among that date's swims. */
function pointAt(points: Point[], x: number, y: number): Point | null {
  if (points.length === 0) return null
  const nearestX = points.reduce((best, p) => (Math.abs(p.x - x) < Math.abs(best - x) ? p.x : best), points[0]!.x)
  return points
    .filter((p) => Math.abs(p.x - nearestX) <= SAME_COLUMN)
    .reduce((best, p) => (Math.abs(p.y - y) < Math.abs(best.y - y) ? p : best))
}

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  })
}

function formatDelta(ms: number): string {
  const abs = Math.abs(ms)
  const text = abs >= 60_000 ? formatTime(abs) : (abs / 1000).toFixed(2)
  return `${ms < 0 ? "−" : "+"}${text}`
}

/** Progression chart for one event + course: faster times plot higher, dates to scale. Opens on the last 5 years. */
export function ProgressionChart({
  swims: swimRows,
  event,
  course,
  onDragChange,
}: {
  swims: ProgressionSwimRow[]
  event: string
  course: string
  /** A drag across the chart began or ended: the page holds still meanwhile (iOS would scroll it). */
  onDragChange?: (dragging: boolean) => void
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const [windowStart] = useState(() => Date.now() - PROGRESSION_WINDOW_MS)
  const [showFullHistory, setShowFullHistory] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [width, setWidth] = useState(0)

  const sel = useMemo(
    () =>
      swimRows
        .map(toSwim)
        .filter((s): s is Swim => s != null && s.event === event && s.course === course)
        .sort(chronological),
    [swimRows, event, course]
  )
  const bests = useMemo(() => progressionBests(sel, (s) => s.meet || s.date.slice(0, 10)), [sel])

  // Dragging sideways moves the selection from swim to swim. Only a clearly sideways drag counts, so
  // the page still scrolls from the chart; onDragChange tells the page to hold still once it starts.
  const pointsRef = useRef<Point[]>([])
  const dragStart = useRef({ x: 0, y: 0 })
  const onDragChangeRef = useRef(onDragChange)
  onDragChangeRef.current = onDragChange
  const drag = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        onDragChangeRef.current?.(true)
        const { locationX: x, locationY: y } = e.nativeEvent
        dragStart.current = { x, y }
        setSelectedId(pointAt(pointsRef.current, x, y)?.swim.id ?? null)
      },
      onPanResponderMove: (_, g) => {
        const { x, y } = dragStart.current
        setSelectedId(pointAt(pointsRef.current, x + g.dx, y + g.dy)?.swim.id ?? null)
      },
      onPanResponderRelease: () => onDragChangeRef.current?.(false),
      onPanResponderTerminate: () => onDragChangeRef.current?.(false),
    })
  ).current

  if (sel.length === 0) return null

  const pb = sel.reduce((best, s) => (s.timeMs < best.timeMs ? s : best), sel[0]!)
  const windowed = progressionWindowed(sel, windowStart)
  const useWindow = windowed.hasOlder && !showFullHistory
  const plotted = useWindow ? windowed.plotted : sel
  const all = plotted
  const dates = all.map((s) => Date.parse(s.date))
  const firstMs = Math.min(...dates)
  const lastMs = Math.max(...dates)
  const spanMs = lastMs - firstMs
  const axis = progressionTimeAxis(Math.min(...all.map((s) => s.timeMs)), Math.max(...all.map((s) => s.timeMs)))

  const plotW = Math.max(0, width - Y_AXIS_W)
  const xAt = (ms: number) =>
    Y_AXIS_W + (spanMs === 0 ? plotW / 2 : PAD_X + ((ms - firstMs) / spanMs) * (plotW - 2 * PAD_X))
  const yAt = (ms: number) => PAD_TOP + ((ms - axis.min) / (axis.max - axis.min)) * (PLOT_H - PAD_TOP - PAD_BOTTOM)
  const points: Point[] = plotted.map((s) => ({ swim: s, x: xAt(Date.parse(s.date)), y: yAt(s.timeMs) }))
  pointsRef.current = points
  const r = progressionDotRadius(plotW - 2 * PAD_X, points.length)
  const selected = points.find((p) => p.swim.id === selectedId) ?? null
  const pbPoint = points.find((p) => p.swim.id === pb.id) ?? null

  const yearLines = progressionYearTicks(firstMs, lastMs).map((t) => ({ year: t.year, x: xAt(t.ms) }))
  const yearLabels: typeof yearLines = []
  for (const tick of yearLines) {
    const prev = yearLabels[yearLabels.length - 1]
    if (tick.x < Y_AXIS_W + END_LABEL_W || tick.x > width - END_LABEL_W) continue
    if (prev && tick.x - prev.x < YEAR_LABEL_GAP) continue
    yearLabels.push(tick)
  }

  const charted = sel.length > 1

  function onLayout(e: LayoutChangeEvent) {
    setWidth(Math.round(e.nativeEvent.layout.width))
  }

  function onPress(e: GestureResponderEvent) {
    const { locationX, locationY } = e.nativeEvent
    const tapped = pointAt(points, locationX, locationY)
    setSelectedId(tapped && tapped.swim.id !== selectedId ? tapped.swim.id : null)
  }

  const improvement = selected ? bests.improvement.get(selected.swim.id) ?? null : null
  const noun = sel.length === 1 ? "swim" : "swims"

  return (
    <View>
      <View style={styles.headerRow}>
        <View style={{ flexShrink: 1 }}>
          <Text style={styles.eyebrow}>
            Personal best · {course}
          </Text>
          <Text style={styles.pbTime}>{markUnofficial(formatTime(pb.timeMs), pb.unofficial)}</Text>
        </View>
      </View>

      {!charted ? (
        <View style={styles.single}>
          <Muted style={{ textAlign: "center" }}>One swim so far. The chart starts with the second.</Muted>
        </View>
      ) : (
        <>
          <View {...drag.panHandlers}>
          <Pressable
            onLayout={onLayout}
            onPress={onPress}
            style={{ height: PLOT_H + X_AXIS_H }}
            accessibilityRole="image"
            accessibilityLabel={`${event} ${course} progression: ${points.length} ${noun} from ${formatMonthYear(new Date(firstMs))} to ${formatMonthYear(new Date(lastMs))}. Personal best ${formatTime(pb.timeMs)}.`}
          >
            {width > 0 ? (
              // Not a touch target itself, so a press's location is relative to the Pressable.
              <View pointerEvents="none">
              <Svg width={width} height={PLOT_H + X_AXIS_H}>
                {axis.ticks.map((t, i) => (
                  <Line
                    key={`g${t}`}
                    x1={Y_AXIS_W}
                    x2={width}
                    y1={yAt(t)}
                    y2={yAt(t)}
                    stroke={i === axis.ticks.length - 1 ? c.border : c.borderSecondary}
                    strokeWidth={1}
                  />
                ))}
                {axis.ticks.map((t) => (
                  <SvgText
                    key={`l${t}`}
                    x={Y_AXIS_W - 8}
                    y={yAt(t) + 3.5}
                    textAnchor="end"
                    fontSize={10}
                    fill={c.textTertiary}
                  >
                    {formatProgressionAxisTime(t, axis.step)}
                  </SvgText>
                ))}
                {yearLines.map((tick) => (
                  <Line
                    key={`y${tick.year}`}
                    x1={tick.x}
                    x2={tick.x}
                    y1={PAD_TOP}
                    y2={PLOT_H - PAD_BOTTOM}
                    stroke={c.borderSecondary}
                    strokeDasharray="2 4"
                  />
                ))}
                {selected ? (
                  <Line
                    x1={selected.x}
                    x2={selected.x}
                    y1={PAD_TOP - 6}
                    y2={PLOT_H - PAD_BOTTOM}
                    stroke={c.border}
                    strokeWidth={1}
                  />
                ) : null}
                {points.length > 1 ? (
                  <Polyline
                    points={points.map((p) => `${p.x},${p.y}`).join(" ")}
                    fill="none"
                    stroke={c.primary}
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                ) : null}
                {points.map((p) => {
                  const isPb = p.swim.id === pb.id
                  const wasPb = bests.pbAtTime.has(p.swim.id)
                  const color = isPb || wasPb ? c.primary : c.textTertiary
                  // An unofficial (intrasquad) swim is a hollow ring in the same color.
                  return p.swim.unofficial ? (
                    <Circle
                      key={p.swim.id}
                      cx={p.x}
                      cy={p.y}
                      r={(isPb ? r + 1.5 : r) - 0.75}
                      fill={c.bgContainer}
                      stroke={color}
                      strokeWidth={1.5}
                    />
                  ) : (
                    <Circle
                      key={p.swim.id}
                      cx={p.x}
                      cy={p.y}
                      r={isPb ? r + 1.5 : r}
                      fill={color}
                      stroke={c.bgContainer}
                      strokeWidth={isPb ? 2 : 1.5}
                    />
                  )
                })}
                {selected ? (
                  <Circle
                    cx={selected.x}
                    cy={selected.y}
                    r={(selected.swim.id === pb.id ? r + 1.5 : r) + 3.5}
                    fill="none"
                    stroke={c.primary}
                    strokeWidth={1.5}
                  />
                ) : null}
                {pbPoint ? (
                  <SvgText
                    x={pbPoint.x}
                    y={pbPoint.y - r - 8}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight="600"
                    fill={c.accent}
                  >
                    {pbPoint.swim.unofficial ? "*PB" : "PB"}
                  </SvgText>
                ) : null}
                {spanMs === 0 ? (
                  <SvgText x={Y_AXIS_W + plotW / 2} y={PLOT_H + 14} textAnchor="middle" fontSize={10} fill={c.textTertiary}>
                    {formatMonthYear(new Date(firstMs))}
                  </SvgText>
                ) : (
                  <>
                    <SvgText x={Y_AXIS_W} y={PLOT_H + 14} textAnchor="start" fontSize={10} fill={c.textTertiary}>
                      {formatMonthYear(new Date(firstMs))}
                    </SvgText>
                    {yearLabels.map((tick) => (
                      <SvgText
                        key={`yl${tick.year}`}
                        x={tick.x}
                        y={PLOT_H + 14}
                        textAnchor="middle"
                        fontSize={10}
                        fill={c.textTertiary}
                      >
                        {String(tick.year)}
                      </SvgText>
                    ))}
                    <SvgText x={width} y={PLOT_H + 14} textAnchor="end" fontSize={10} fill={c.textTertiary}>
                      {formatMonthYear(new Date(lastMs))}
                    </SvgText>
                  </>
                )}
              </Svg>
              </View>
            ) : null}
          </Pressable>
          </View>

          <View style={styles.detail}>
            {selected ? (
              <>
                <View style={styles.detailTop}>
                  <Text style={styles.detailTime}>
                    {markUnofficial(formatTime(selected.swim.timeMs), selected.swim.unofficial)}
                  </Text>
                  {selected.swim.id === pb.id ? <Text style={styles.pbBadge}>PB</Text> : null}
                  {improvement != null ? (
                    <Text style={[styles.delta, { color: improvement < 0 ? c.successText : c.error }]}>
                      {formatDelta(improvement)}
                    </Text>
                  ) : null}
                </View>
                <Text style={styles.detailMeta} numberOfLines={1}>
                  {[formatDay(selected.swim.date), selected.swim.meet || null, selected.swim.unofficial ? "Unofficial" : null]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </>
            ) : (
              <Muted>Drag across the chart to see each swim.</Muted>
            )}
          </View>
        </>
      )}

      {windowed.hasOlder ? (
        <Pressable
          onPress={() => {
            setSelectedId(null)
            setShowFullHistory((v) => !v)
          }}
          hitSlop={8}
          style={styles.historyButton}
        >
          <Text style={styles.historyText}>
            {showFullHistory ? "Show last 5 years" : `Show full history (${sel.length} swims)`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    headerRow: {
      flexDirection: "row",
      alignItems: "flex-end",
      justifyContent: "space-between",
      gap: spacing.sm,
      marginTop: spacing.xxs,
      marginBottom: spacing.sm,
    },
    eyebrow: { fontSize: 11, fontWeight: "600", letterSpacing: 0.4, textTransform: "uppercase", color: c.accent },
    pbTime: { marginTop: 2, fontSize: 28, fontWeight: "600", color: c.text, fontVariant: ["tabular-nums"] },
    single: {
      height: 88,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.md,
      borderRadius: radii.md,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: c.border,
    },
    detail: { height: 48, marginTop: spacing.xs, justifyContent: "center" },
    detailTop: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
    detailTime: { fontSize: 15, fontWeight: "600", color: c.text, fontVariant: ["tabular-nums"] },
    pbBadge: {
      overflow: "hidden",
      borderRadius: radii.sm,
      paddingHorizontal: 6,
      paddingVertical: 1,
      fontSize: 11,
      fontWeight: "700",
      color: c.accent,
      backgroundColor: c.primaryBg,
    },
    delta: { fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
    detailMeta: { marginTop: 2, fontSize: 13, color: c.textSecondary },
    historyButton: { alignSelf: "flex-end", marginTop: spacing.xs },
    historyText: { fontSize: 12, fontWeight: "500", color: c.textTertiary },
  })
}
