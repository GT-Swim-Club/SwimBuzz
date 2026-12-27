import { useMemo, useState } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"
import { entryTime, type ProgramEvent } from "@swimbuzz/shared/intrasquad"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { usePalette } from "@swimbuzz/ui"
import { TeamPillFor, type RunProps } from "./ui"

type Spot = { heat: number; lane: number }

/** An event's heats. Two lanes pressed one after the other trade swimmers. */
export function HeatLanes({
  item: { event, rows, heats },
  names,
  state,
  run,
  pending,
}: Pick<RunProps, "state" | "run" | "pending"> & { item: ProgramEvent; names: ReadonlyMap<string, string> }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const [picked, setPicked] = useState<Spot | null>(null)

  /** First tap picks a swimmer up, the second puts them down. */
  function tap(spot: Spot, filled: boolean) {
    if (!picked) return setPicked(filled ? spot : null)
    setPicked(null)
    if (picked.heat === spot.heat && picked.lane === spot.lane) return
    void run({ type: "moveLane", eventId: event.id, from: picked, to: spot })
  }

  return Array.from({ length: heats }, (_, i) => i + 1).map((heat) => (
    <View key={heat} style={styles.heat}>
      <Text style={styles.heatLabel}>
        Heat {heat} of {heats}
      </Text>
      {state.settings.lanes.map((lane) => {
        const row = rows.find((r) => r.heat === heat && r.lane === lane)
        const on = picked?.heat === heat && picked.lane === lane
        return (
          <Pressable
            key={lane}
            accessibilityRole="button"
            accessibilityLabel={`Heat ${heat}, lane ${lane}${row ? `, ${row.entry.name}` : ", empty"}`}
            accessibilityState={{ selected: on }}
            disabled={event.posted || pending || (!row && !picked)}
            onPress={() => tap({ heat, lane }, Boolean(row))}
            style={({ pressed }) => [styles.lane, on && styles.laneOn, pressed && !on && styles.pressed]}
          >
            <Text style={styles.laneNumber}>{lane}</Text>
            {row ? (
              <>
                <View style={{ flex: 1 }}>
                  <View style={styles.nameRow}>
                    <Text numberOfLines={1} style={styles.name}>
                      {row.entry.name}
                    </Text>
                    {event.isRelay ? null : <TeamPillFor settings={state.settings} team={row.entry.team} />}
                  </View>
                  {row.entry.relay ? (
                    <Text style={styles.detail}>{row.entry.relay.legs.map((id) => names.get(id)).join(", ")}</Text>
                  ) : null}
                </View>
                <Text style={styles.seed}>{entryTime(row.entry)}</Text>
              </>
            ) : null}
          </Pressable>
        )
      })}
    </View>
  ))
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    heat: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth, paddingBottom: 4 },
    heatLabel: { color: c.textTertiary, fontSize: 13, fontWeight: "600", paddingBottom: 2, paddingHorizontal: spacing.sm, paddingTop: 10 },
    lane: { alignItems: "center", flexDirection: "row", gap: spacing.sm, minHeight: 40, paddingHorizontal: spacing.sm, paddingVertical: 4 },
    laneOn: { backgroundColor: c.primaryBg },
    pressed: { backgroundColor: c.bgHover },
    laneNumber: { color: c.accent, fontSize: 15, fontVariant: ["tabular-nums"], fontWeight: "600", minWidth: 16, textAlign: "right" },
    nameRow: { alignItems: "center", flexDirection: "row", gap: 6 },
    name: { color: c.text, flexShrink: 1, fontSize: 15 },
    detail: { color: c.textSecondary, fontSize: 13, marginTop: 1 },
    seed: { color: c.textSecondary, fontSize: 14, fontVariant: ["tabular-nums"] },
  })
}
