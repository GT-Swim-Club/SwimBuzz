import type { ReactNode } from "react"
import { StyleSheet, Text, View } from "react-native"
import { formatOrdinal, formatPoints, formatSeedTimeDelta } from "@swimbuzz/shared"
import { BottomSheet, Button, usePalette } from "@swimbuzz/ui"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { medalColor } from "./HighlightTile"
import { EventBadge } from "./intrasquad/ui"

export type SwimDetailRound = {
  /** "Prelims", "Timed Finals"; empty when it isn't known yet. */
  label: string
  time?: string
  /** DQ, NS… in place of a time. */
  status?: string
  place?: number
  points?: number
  /** Its place can be a podium finish (not a prelims one). */
  podium: boolean
  seed?: string
  /** What the time drop is measured from when it isn't `seed`: a finals swim's prelims seed. */
  deltaSeed?: string
  heat?: string
  startTime?: string
  lane?: number
  splits: { distance: number; time: string }[]
}

export type SwimDetail = {
  eventNumber?: number
  /** The swimmer, or a relay's name. */
  name: string
  event: string
  /** One round, or prelims then finals. */
  rounds: SwimDetailRound[]
  /** A relay's swimmers in leg order. */
  legs: { name: string; split: string }[]
}

/** The time drop from a seed, "−0.14", with its color; null without both times. */
export function timeDrop(c: ColorPalette, seed: string | null | undefined, time: string | null | undefined) {
  // An intrasquad's times carry a "*".
  const delta = seed && time ? formatSeedTimeDelta(seed, time.replace("*", "")) : null
  if (!delta) return null
  const faster = delta.startsWith("-")
  return { label: delta.replace("-", "−"), color: faster ? c.successText : c.error }
}

/** Everything about a swim or relay, opened from its row in the team summary, like the web's. */
export function SwimDetailSheet({
  detail,
  onClose,
  onEditHeatLane,
}: {
  detail: SwimDetail
  onClose: () => void
  /** For coaches, when there's a round, heat or lane to fill in. */
  onEditHeatLane?: () => void
}) {
  const c = usePalette()
  const { rounds, legs } = detail
  const head = rounds[rounds.length - 1]!
  const drop = timeDrop(c, head.deltaSeed ?? head.seed, head.time)
  const splitRounds = rounds.filter((round) => round.splits.length > 1)
  const distances = [...new Set(splitRounds.flatMap((round) => round.splits.map((s) => s.distance)))].sort((a, b) => a - b)
  const legSplits = legs.some((leg) => leg.split)

  const facts: { label: string; value: (round: SwimDetailRound) => string }[] = [
    // Two rounds each get a column with their own time and place; a lone one has them up top.
    ...(rounds.length > 1
      ? [
          { label: "Time", value: (r: SwimDetailRound) => r.time ?? r.status ?? "—" },
          {
            label: "Place",
            value: (r: SwimDetailRound) =>
              [r.place != null ? formatOrdinal(r.place) : "—", r.points != null ? `${formatPoints(r.points)} pts` : null]
                .filter(Boolean)
                .join(" · "),
          },
        ]
      : []),
    { label: "Seed", value: (r) => r.seed ?? "NT" },
    { label: "Heat", value: (r) => [r.heat, r.startTime].filter(Boolean).join(" · ") || "—" },
    { label: "Lane", value: (r) => (r.lane != null ? String(r.lane) : "—") },
  ]

  return (
    <BottomSheet visible onClose={onClose} scroll={distances.length > 8}>
      <View style={styles.header}>
        {detail.eventNumber ? <EventBadge number={detail.eventNumber} /> : null}
        <View style={styles.fill}>
          <Text style={{ color: c.textSecondary, fontSize: 14, fontWeight: "500" }}>{detail.name}</Text>
          <Text accessibilityRole="header" style={{ color: c.text, fontSize: 18, fontWeight: "700" }}>
            {detail.event}
          </Text>
          {head.label ? <Text style={{ color: c.textSecondary, fontSize: 14 }}>{head.label}</Text> : null}
        </View>
        {head.time || head.status ? (
          <View style={styles.result}>
            <Text style={[styles.number, { color: head.time ? c.text : c.warningText, fontSize: 24, fontWeight: "700" }]}>
              {head.time ?? head.status}
            </Text>
            <Text style={[styles.number, { color: c.textTertiary, fontSize: 14 }]}>
              {drop ? <Text style={{ color: drop.color }}>{drop.label}</Text> : null}
              {drop && head.place != null ? " · " : null}
              {head.place != null ? (
                <Text style={{ color: (head.podium && medalColor(c, head.place)) || c.text, fontWeight: "600" }}>
                  {formatOrdinal(head.place)}
                </Text>
              ) : null}
              {head.points != null ? `${drop || head.place != null ? " · " : ""}${formatPoints(head.points)} pts` : null}
            </Text>
          </View>
        ) : null}
      </View>

      <Table>
        {rounds.length > 1 ? <TableRow head cells={["", ...rounds.map((round) => round.label)]} /> : null}
        {facts.map(({ label, value }, index) => (
          <TableRow key={label} first={rounds.length === 1 && index === 0} cells={[label, ...rounds.map(value)]} />
        ))}
      </Table>

      {legs.length > 0 ? (
        <Table>
          <TableRow head cells={["Swimmers", ...(legSplits ? ["Split"] : [])]} />
          {legs.map((leg, index) => (
            <TableRow key={`${index}-${leg.name}`} cells={[`${index + 1}  ${leg.name}`, ...(legSplits ? [leg.split || "—"] : [])]} />
          ))}
        </Table>
      ) : null}

      {splitRounds.length > 0 ? (
        <Table>
          <TableRow head cells={["Splits", ...splitRounds.map((round) => (splitRounds.length > 1 ? round.label : ""))]} />
          {distances.map((distance) => (
            <TableRow
              key={distance}
              cells={[
                String(distance),
                ...splitRounds.map((round) => round.splits.find((s) => s.distance === distance)?.time ?? "—"),
              ]}
            />
          ))}
        </Table>
      ) : null}

      {onEditHeatLane ? <Button label="Edit heat & lane" variant="secondary" onPress={onEditHeatLane} /> : null}
    </BottomSheet>
  )
}

function Table({ children }: { children: ReactNode }) {
  const c = usePalette()
  return <View style={[styles.table, { borderColor: c.border }]}>{children}</View>
}

/** A label, then a value per column, right-aligned. */
function TableRow({ cells: [label, ...values], head = false, first = head }: { cells: string[]; head?: boolean; first?: boolean }) {
  const c = usePalette()
  // Prelims and finals get even columns, so their values line up under the headings.
  const columns = values.length > 1
  return (
    <View style={[styles.row, { borderColor: c.border }, first && styles.firstRow, head && { backgroundColor: c.bgHover }]}>
      <Text style={[styles.label, columns && styles.narrowLabel, { color: head ? c.textTertiary : c.textSecondary }]}>{label}</Text>
      {values.map((value, index) => (
        <Text
          key={index}
          style={[styles.value, columns && styles.column, styles.number, { color: head ? c.textTertiary : c.text }, head && { fontWeight: "500" }]}
        >
          {value}
        </Text>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  header: { alignItems: "center", flexDirection: "row", gap: spacing.sm, marginBottom: spacing.md },
  fill: { flex: 1, minWidth: 0 },
  result: { alignItems: "flex-end", flexShrink: 0 },
  number: { fontVariant: ["tabular-nums"] },
  table: { borderCurve: "continuous", borderRadius: 14, borderWidth: 1, marginBottom: spacing.md, overflow: "hidden" },
  row: {
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
  },
  firstRow: { borderTopWidth: 0 },
  label: { flexGrow: 1, flexShrink: 1, fontSize: 14 },
  narrowLabel: { flexGrow: 0, width: 56 },
  column: { flex: 1, minWidth: 0 },
  value: { fontSize: 14, fontWeight: "600", minWidth: 84, textAlign: "right" },
})
