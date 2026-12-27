import { useMemo } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"
import { formatTime, type IntrasquadEventItem } from "@swimbuzz/shared"
import { entrySwims } from "@swimbuzz/shared/intrasquad"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { TextField, usePalette } from "@swimbuzz/ui"

/** Times to fill in with a press, by event name. */
export type KnownTimes = { bests: Record<string, number>; lastSeason?: Record<string, number> }

/** A swim's time, with their best and last season's to fill it in with. */
export function EntryTime({
  swim,
  label,
  value,
  known,
  onChange,
}: {
  swim: string
  label: string
  value: string
  known: KnownTimes
  onChange: (value: string) => void
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const best = known.bests[swim]
  const last = known.lastSeason?.[swim]
  const fills = [
    { text: "Use PB", ms: best },
    // The same swim when their best is from last season.
    { text: "Last Season", ms: last === best ? undefined : last },
  ].filter(({ ms }) => ms && formatTime(ms) !== value)
  return (
    <View style={styles.time}>
      {fills.length > 0 ? (
        <View style={styles.fills}>
          {fills.map(({ text, ms }) => (
            <Pressable
              key={text}
              accessibilityRole="button"
              accessibilityLabel={`${text}, ${formatTime(ms!)}`}
              hitSlop={{ left: 8, right: 8, top: 4, bottom: 4 }}
              onPress={() => onChange(formatTime(ms!))}
            >
              <Text style={styles.fill}>{text}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={styles.inputWrap}>
        <TextField
          accessibilityLabel={label}
          placeholder="Time"
          keyboardType="numbers-and-punctuation"
          value={value}
          onChangeText={onChange}
          style={styles.input}
        />
      </View>
    </View>
  )
}

/** Under a relay that's picked: what they'd go on each different leg. */
export function RelayTimes({
  event,
  values,
  known,
  onChange,
}: {
  event: IntrasquadEventItem
  values: string[]
  known: KnownTimes
  onChange: (values: string[]) => void
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const swims = entrySwims(event)
  return (
    <View style={styles.relay}>
      {swims.map((swim, i) => (
        <View key={swim} style={styles.leg}>
          <Text style={styles.swim}>{swim}</Text>
          <EntryTime
            swim={swim}
            label={`${event.event} ${swim} time`}
            value={values[i]!}
            known={known}
            onChange={(value) => onChange(values.map((v, x) => (x === i ? value : v)))}
          />
        </View>
      ))}
      {swims.length > 1 ? <Text style={styles.note}>{"A stroke left blank won't be swum."}</Text> : null}
    </View>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    time: { alignItems: "center", flexDirection: "row", gap: spacing.sm },
    fills: { alignItems: "flex-end", gap: 8 },
    fill: { color: c.accent, fontSize: 13, fontWeight: "600" },
    input: { minWidth: 92, textAlign: "right" },
    // TextField leaves room below for a form, which sets it too high in a row.
    inputWrap: { marginBottom: -spacing.sm },
    relay: { gap: spacing.xs, paddingBottom: spacing.sm, paddingLeft: spacing.sm + 34, paddingRight: spacing.sm },
    leg: { alignItems: "center", flexDirection: "row", gap: spacing.sm },
    swim: { color: c.textSecondary, flex: 1, fontSize: 15 },
    note: { color: c.textTertiary, fontSize: 13 },
  })
}
